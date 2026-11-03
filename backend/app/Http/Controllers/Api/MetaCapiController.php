<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MetaCapiSetting;
use App\Services\MetaCapiService;
use Illuminate\Http\Request;

class MetaCapiController extends Controller
{
    /**
     * Get current Meta CAPI configuration & status
     */
    public function getSettings()
    {
        $settings = MetaCapiSetting::getActive();

        return response()->json([
            'success' => true,
            'settings' => $settings,
        ]);
    }

    /**
     * Update Meta CAPI settings
     */
    public function updateSettings(Request $request)
    {
        $validated = $request->validate([
            'dataset_id' => 'required|string|max:100',
            'access_token' => 'required|string',
            'api_version' => 'nullable|string|max:20',
            'is_enabled' => 'nullable|boolean',
            'test_event_code' => 'nullable|string|max:100',
            'auto_send_on_lead_create' => 'nullable|boolean',
            'auto_send_on_lead_qualify' => 'nullable|boolean',
            'auto_send_on_appointment' => 'nullable|boolean',
            'auto_send_on_deal_won' => 'nullable|boolean',
        ]);

        $settings = MetaCapiSetting::getActive();
        $settings->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'Meta Conversions API settings updated successfully.',
            'settings' => $settings->fresh(),
        ]);
    }

    /**
     * Send test event to Meta
     */
    public function sendTestEvent(Request $request)
    {
        $testCode = $request->input('test_event_code');
        $result = MetaCapiService::sendTestEvent($testCode);

        $settings = MetaCapiSetting::getActive();

        if (!empty($result['success'])) {
            return response()->json([
                'success' => true,
                'message' => 'Test event successfully sent to Meta Events Manager!',
                'result' => $result,
                'settings' => $settings,
            ]);
        }

        return response()->json([
            'success' => false,
            'message' => $result['message'] ?? 'Failed to send test event to Meta.',
            'result' => $result,
            'settings' => $settings,
        ], 400);
    }
}
