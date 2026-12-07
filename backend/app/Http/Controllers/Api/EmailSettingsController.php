<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\EmailSetting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Validator;

class EmailSettingsController extends Controller
{
    /**
     * Get the active email & SMTP configuration
     */
    public function getEmailSettings()
    {
        $settings = EmailSetting::current();

        $data = $settings->toArray();
        // Mask password for security
        $data['mail_password_masked'] = !empty($settings->mail_password) ? '••••••••••••' : '';
        $data['has_password'] = !empty($settings->mail_password);
        unset($data['mail_password']); // Do not expose raw password in GET

        return response()->json([
            'success'  => true,
            'settings' => $data,
        ]);
    }

    /**
     * Update email & SMTP configuration
     */
    public function saveEmailSettings(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'mail_host'         => 'required|string|max:255',
            'mail_port'         => 'required|integer|min:1|max:65535',
            'mail_scheme'       => 'nullable|string|in:smtps,tls,ssl,null,',
            'mail_username'     => 'required|string|max:255',
            'mail_password'     => 'nullable|string',
            'mail_from_address' => 'required|email|max:255',
            'mail_from_name'    => 'required|string|max:255',
            'default_domain'    => 'required|string|max:255',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => $validator->errors()->first(),
                'errors'  => $validator->errors(),
            ], 422);
        }

        $settings = EmailSetting::current();

        $updateData = [
            'mail_host'         => $request->input('mail_host'),
            'mail_port'         => (int) $request->input('mail_port'),
            'mail_scheme'       => $request->input('mail_scheme') ?: null,
            'mail_username'     => $request->input('mail_username'),
            'mail_from_address' => $request->input('mail_from_address'),
            'mail_from_name'    => $request->input('mail_from_name'),
            'default_domain'    => $request->input('default_domain', 'fsadvisory.ae'),
            'is_active'         => true,
        ];

        // Only update password if a new one was provided (not empty and not masked placeholder)
        $newPassword = $request->input('mail_password');
        if (!empty($newPassword) && !str_starts_with($newPassword, '•••')) {
            $updateData['mail_password'] = $newPassword;
        }

        $settings->update($updateData);
        $settings->applyToRuntimeConfig();

        return response()->json([
            'success' => true,
            'message' => 'Email & SMTP server settings updated successfully!',
            'settings' => $settings->fresh(),
        ]);
    }

    /**
     * Dispatch a real live test email to verify SMTP connection
     */
    public function sendTestEmail(Request $request)
    {
        $request->validate([
            'recipient_email' => 'required|email',
        ]);

        $recipient = $request->input('recipient_email');
        $settings = EmailSetting::current();
        $settings->applyToRuntimeConfig();

        try {
            Mail::raw(
                "Hello,\n\nThis is a test email dispatched from FS Advisory Real Estate CRM to verify your SMTP server configuration.\n\n" .
                "• Host: {$settings->mail_host}\n" .
                "• Port: {$settings->mail_port}\n" .
                "• Encryption: " . ($settings->mail_scheme ?: 'None') . "\n" .
                "• From: {$settings->mail_from_address}\n" .
                "• Official Domain: {$settings->default_domain}\n\n" .
                "Timestamp: " . now()->toDateTimeString() . " GST\n\n" .
                "— FS Advisory CRM Telecommunications & Mail Gateway",
                function ($message) use ($recipient, $settings) {
                    $message->to($recipient)
                            ->from($settings->mail_from_address, $settings->mail_from_name)
                            ->subject("FS Advisory CRM — SMTP Connection Test Verification");
                }
            );

            return response()->json([
                'success' => true,
                'message' => "Test email successfully dispatched to {$recipient} via {$settings->mail_host}:{$settings->mail_port}!",
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => "SMTP Delivery Failed: " . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Get logged-in user's personal SMTP email settings + company server defaults
     */
    public function getMyEmailSettings(Request $request)
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['success' => false, 'message' => 'Unauthenticated'], 401);
        }

        $defaults = EmailSetting::current();

        return response()->json([
            'success' => true,
            'email_configured' => $user->hasEmailConfigured(),
            'settings' => [
                'smtp_username' => $user->smtp_username ?: $user->email,
                'smtp_from_name' => $user->smtp_from_name ?: "{$user->name} — FS Advisory Dubai",
                'smtp_host' => $user->smtp_host ?: $defaults->mail_host,
                'smtp_port' => $user->smtp_port ?: $defaults->mail_port,
                'smtp_scheme' => $user->smtp_scheme !== null ? $user->smtp_scheme : ($defaults->mail_scheme ?: ''),
                'has_password' => !empty($user->smtp_password),
                'smtp_password_masked' => !empty($user->smtp_password) ? '••••••••••••' : '',
            ],
            'defaults' => [
                'mail_host' => $defaults->mail_host,
                'mail_port' => $defaults->mail_port,
                'mail_scheme' => $defaults->mail_scheme ?: '',
            ],
        ]);
    }

    /**
     * Save logged-in user's personal SMTP email credentials
     */
    public function saveMyEmailSettings(Request $request)
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['success' => false, 'message' => 'Unauthenticated'], 401);
        }

        $validator = Validator::make($request->all(), [
            'smtp_username'  => 'required|email|max:255',
            'smtp_password'  => 'nullable|string',
            'smtp_from_name' => 'nullable|string|max:255',
            'smtp_host'      => 'nullable|string|max:255',
            'smtp_port'      => 'nullable|integer|min:1|max:65535',
            'smtp_scheme'    => 'nullable|string|in:smtps,tls,ssl,null,',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => $validator->errors()->first(),
                'errors'  => $validator->errors(),
            ], 422);
        }

        $newPassword = $request->input('smtp_password');
        $hasExistingPassword = !empty($user->smtp_password);
        $isNewPassword = !empty($newPassword) && !str_starts_with($newPassword, '•••');

        if (!$hasExistingPassword && !$isNewPassword) {
            return response()->json([
                'success' => false,
                'message' => 'Please enter your email password or app password to connect your account.',
            ], 422);
        }

        $updateData = [
            'smtp_username'  => trim($request->input('smtp_username')),
            'smtp_from_name' => trim($request->input('smtp_from_name', '')) ?: "{$user->name} — FS Advisory Dubai",
            'smtp_host'      => trim($request->input('smtp_host', '')) ?: null,
            'smtp_port'      => $request->filled('smtp_port') ? (int) $request->input('smtp_port') : null,
            'smtp_scheme'    => $request->input('smtp_scheme') ?: null,
        ];

        if ($isNewPassword) {
            $updateData['smtp_password'] = $newPassword;
        }

        $user->update($updateData);
        $freshUser = $user->fresh();

        return response()->json([
            'success' => true,
            'message' => 'Your personal email credentials have been saved!',
            'email_configured' => $freshUser->hasEmailConfigured(),
            'smtp_username' => $freshUser->smtp_username,
        ]);
    }

    /**
     * Send a test email strictly using the logged-in user's personal SMTP credentials
     */
    public function testMyEmailSettings(Request $request)
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['success' => false, 'message' => 'Unauthenticated'], 401);
        }

        $request->validate([
            'recipient_email' => 'required|email',
        ]);

        if (!$user->hasEmailConfigured()) {
            return response()->json([
                'success' => false,
                'message' => 'Please save your email credentials first before running a connection test.',
            ], 422);
        }

        $recipient = $request->input('recipient_email');
        $user->applyUserSmtpConfig();
        $fromAddress = $user->smtp_username;
        $fromName = $user->smtp_from_name ?: "{$user->name} — FS Advisory Dubai";
        $defaults = EmailSetting::current();
        $host = $user->smtp_host ?: $defaults->mail_host;
        $port = $user->smtp_port ?: $defaults->mail_port;

        try {
            Mail::raw(
                "Hello,\n\nThis is a personal email connection test from FS Advisory Real Estate CRM.\n\n" .
                "• Advisor: {$user->name}\n" .
                "• Sender Email: {$fromAddress}\n" .
                "• SMTP Host: {$host}:{$port}\n\n" .
                "Timestamp: " . now()->toDateTimeString() . " GST\n\n" .
                "— FS Advisory CRM",
                function ($message) use ($recipient, $fromAddress, $fromName) {
                    $message->to($recipient)
                            ->from($fromAddress, $fromName)
                            ->subject("FS Advisory CRM — Personal Email Connection Verified");
                }
            );

            return response()->json([
                'success' => true,
                'message' => "Test email sent from {$fromAddress} to {$recipient}!",
            ]);
        } catch (\Throwable $e) {
            return response()->json([
                'success' => false,
                'message' => "SMTP Delivery Failed: " . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Disconnect / clear logged-in user's personal SMTP credentials
     */
    public function clearMyEmailSettings(Request $request)
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['success' => false, 'message' => 'Unauthenticated'], 401);
        }

        $user->update([
            'smtp_host'      => null,
            'smtp_port'      => null,
            'smtp_scheme'    => null,
            'smtp_username'  => null,
            'smtp_password'  => null,
            'smtp_from_name' => null,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Personal email disconnected. Opportunity email sending is now disabled for your account.',
            'email_configured' => false,
        ]);
    }
}
