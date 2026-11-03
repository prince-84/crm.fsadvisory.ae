<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\Opportunity;
use App\Models\Appointment;
use App\Models\MetaCapiSetting;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class MetaCapiService
{
    /**
     * Hash string parameter according to Meta specifications (SHA-256 lowercase trimmed)
     */
    public static function hashValue(?string $value): ?string
    {
        if ($value === null) return null;
        $clean = strtolower(trim($value));
        return $clean === '' ? null : hash('sha256', $clean);
    }

    /**
     * Format and hash phone number to E.164 without leading plus / country formatted
     */
    public static function hashPhone(?string $phone): ?string
    {
        if (empty($phone)) return null;
        // Strip non-digits
        $digits = preg_replace('/\D/', '', $phone);
        if (empty($digits)) return null;

        // Auto-format UAE numbers if starting with 05 or 5
        if (str_starts_with($digits, '05') && strlen($digits) === 10) {
            $digits = '971' . substr($digits, 1);
        } elseif (str_starts_with($digits, '5') && strlen($digits) === 9) {
            $digits = '971' . $digits;
        }

        return hash('sha256', $digits);
    }

    /**
     * Extract First and Last Name and hash them
     */
    public static function splitAndHashName(?string $fullName): array
    {
        if (empty($fullName)) return ['fn' => null, 'ln' => null];
        $parts = preg_split('/\s+/', trim($fullName));
        $fn = $parts[0] ?? '';
        $ln = count($parts) > 1 ? implode(' ', array_slice($parts, 1)) : '';

        return [
            'fn' => self::hashValue($fn),
            'ln' => self::hashValue($ln),
        ];
    }

    /**
     * Send event payload to Meta Conversions API
     */
    public static function sendEvent(
        string $eventName,
        array $userData,
        array $customData = [],
        ?string $testEventCodeOverride = null
    ): array {
        try {
            $settings = MetaCapiSetting::getActive();

            if (!$settings->is_enabled) {
                return [
                    'success' => false,
                    'message' => 'Meta Conversions API is currently disabled in CRM settings.',
                    'status' => 'disabled',
                ];
            }

            $datasetId = trim($settings->dataset_id ?? '');
            $accessToken = trim($settings->access_token ?? '');
            $apiVersion = trim($settings->api_version ?: 'v26.0');

            if (empty($datasetId) || empty($accessToken)) {
                return [
                    'success' => false,
                    'message' => 'Dataset ID or Access Token is missing.',
                    'status' => 'missing_credentials',
                ];
            }

            $endpoint = "https://graph.facebook.com/{$apiVersion}/{$datasetId}/events?access_token=" . urlencode($accessToken);

            // Clean user data: remove nulls
            $cleanUserData = array_filter($userData, fn($v) => !empty($v));

            $eventItem = [
                'event_name' => $eventName,
                'event_time' => time(),
                'action_source' => 'system_generated',
                'user_data' => $cleanUserData,
                'custom_data' => array_merge([
                    'event_source' => 'crm',
                    'lead_event_source' => 'FS Advisory CRM',
                ], $customData),
            ];

            $payload = [
                'data' => [$eventItem],
            ];

            $testCode = $testEventCodeOverride ?? $settings->test_event_code;
            if (!empty($testCode)) {
                $payload['test_event_code'] = trim($testCode);
            }

            $response = Http::withoutVerifying()
                ->timeout(10)
                ->post($endpoint, $payload);

            $status = $response->status();
            $body = $response->json() ?? [];
            $rawBody = $response->body();

            $isSuccess = $status >= 200 && $status < 300;

            // Audit status update
            $settings->update([
                'last_event_sent_at' => now(),
                'last_event_status' => $isSuccess ? "Success ({$eventName} - HTTP {$status})" : "Error (HTTP {$status})",
                'last_event_response' => mb_substr($rawBody, 0, 1000),
            ]);

            if ($isSuccess) {
                Log::info("Meta CAPI event [{$eventName}] dispatched successfully.", [
                    'fbtrace_id' => $body['fbtrace_id'] ?? null,
                    'events_received' => $body['events_received'] ?? 1,
                ]);
            } else {
                Log::warning("Meta CAPI event [{$eventName}] returned non-200.", [
                    'status' => $status,
                    'response' => $rawBody,
                ]);
            }

            return [
                'success' => $isSuccess,
                'status_code' => $status,
                'data' => $body,
                'raw' => $rawBody,
            ];
        } catch (\Throwable $e) {
            Log::error("Meta CAPI Exception for [{$eventName}]: " . $e->getMessage(), [
                'trace' => $e->getTraceAsString(),
            ]);

            try {
                $settings = MetaCapiSetting::getActive();
                $settings->update([
                    'last_event_sent_at' => now(),
                    'last_event_status' => "Exception: " . mb_substr($e->getMessage(), 0, 100),
                    'last_event_response' => mb_substr($e->getMessage(), 0, 1000),
                ]);
            } catch (\Throwable) {}

            return [
                'success' => false,
                'message' => $e->getMessage(),
                'status' => 'exception',
            ];
        }
    }

    /**
     * Build User Data array from a Contact
     */
    protected static function buildUserDataFromContact(Contact $contact): array
    {
        $userData = [];

        // 1. Email (hashed)
        if (!empty($contact->email) && !str_ends_with($contact->email, '@fsadvisory-lead.ae')) {
            $hashedEmail = self::hashValue($contact->email);
            if ($hashedEmail) $userData['em'] = [$hashedEmail];
        }

        // 2. Phone (hashed)
        if (!empty($contact->phone)) {
            $hashedPhone = self::hashPhone($contact->phone);
            if ($hashedPhone) $userData['ph'] = [$hashedPhone];
        }

        // 3. Name (hashed fn / ln)
        if (!empty($contact->name)) {
            $nameParts = self::splitAndHashName($contact->name);
            if ($nameParts['fn']) $userData['fn'] = [$nameParts['fn']];
            if ($nameParts['ln']) $userData['ln'] = [$nameParts['ln']];
        }

        // 4. Meta Lead ID (unhashed raw string / integer)
        if (!empty($contact->meta_lead_id)) {
            $userData['lead_id'] = is_numeric($contact->meta_lead_id) 
                ? (int) $contact->meta_lead_id 
                : $contact->meta_lead_id;
        }

        // 5. Click IDs
        if (!empty($contact->fbc)) $userData['fbc'] = $contact->fbc;
        if (!empty($contact->fbp)) $userData['fbp'] = $contact->fbp;

        return $userData;
    }

    /**
     * Trigger: New Lead Created in CRM
     */
    public static function sendLeadCreated(Contact $contact): array
    {
        $settings = MetaCapiSetting::getActive();
        if (!$settings->is_enabled || !$settings->auto_send_on_lead_create) {
            return ['skipped' => true];
        }

        $userData = self::buildUserDataFromContact($contact);
        $customData = [
            'lead_type' => $contact->lead_type ?? 'Inbound',
            'source' => $contact->source ?? 'Meta',
            'utm_campaign' => $contact->utm_campaign ?? null,
        ];

        return self::sendEvent('Lead', $userData, $customData);
    }

    /**
     * Trigger: Lead Qualified / Opportunity Created
     */
    public static function sendLeadQualified(Contact $contact, ?Opportunity $opportunity = null): array
    {
        $settings = MetaCapiSetting::getActive();
        if (!$settings->is_enabled || !$settings->auto_send_on_lead_qualify) {
            return ['skipped' => true];
        }

        $userData = self::buildUserDataFromContact($contact);
        $customData = [
            'lead_status' => 'Qualified',
            'opportunity_type' => $opportunity->opportunity_type ?? 'Buyer',
            'budget' => $opportunity->budget_max ?: ($opportunity->budget_min ?: null),
            'currency' => 'AED',
        ];

        return self::sendEvent('QualifiedLead', $userData, $customData);
    }

    /**
     * Trigger: Meeting / Viewing Scheduled
     */
    public static function sendMeetingScheduled(Contact $contact, ?Appointment $appointment = null, ?Opportunity $opportunity = null): array
    {
        $settings = MetaCapiSetting::getActive();
        if (!$settings->is_enabled || !$settings->auto_send_on_appointment) {
            return ['skipped' => true];
        }

        $userData = self::buildUserDataFromContact($contact);
        $customData = [
            'schedule_type' => $appointment->type ?? 'Meeting / Viewing',
            'opportunity_id' => $opportunity->id ?? $appointment->opportunity_id ?? null,
            'currency' => 'AED',
        ];

        return self::sendEvent('Schedule', $userData, $customData);
    }

    /**
     * Trigger: Opportunity Won / Closed
     */
    public static function sendDealWon(Contact $contact, Opportunity $opportunity): array
    {
        $settings = MetaCapiSetting::getActive();
        if (!$settings->is_enabled || !$settings->auto_send_on_deal_won) {
            return ['skipped' => true];
        }

        $userData = self::buildUserDataFromContact($contact);
        $value = $opportunity->budget_max ?: ($opportunity->budget_min ?: 1000000);

        $customData = [
            'deal_status' => 'Closed Won',
            'value' => (float) $value,
            'currency' => 'AED',
            'opportunity_type' => $opportunity->opportunity_type ?? 'Deal',
        ];

        return self::sendEvent('Purchase', $userData, $customData);
    }

    /**
     * Send instant test event to verify Meta integration
     */
    public static function sendTestEvent(?string $testEventCode = null): array
    {
        $userData = [
            'em' => [hash('sha256', 'lead.test@fsadvisory.ae')],
            'ph' => [hash('sha256', '971501234567')],
            'fn' => [hash('sha256', 'FS')],
            'ln' => [hash('sha256', 'Advisory')],
        ];

        $customData = [
            'test_mode' => true,
            'lead_event_source' => 'FS Advisory CRM Health Check',
            'value' => 500000,
            'currency' => 'AED',
        ];

        return self::sendEvent('Lead', $userData, $customData, $testEventCode);
    }
}
