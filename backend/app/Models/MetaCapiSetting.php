<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class MetaCapiSetting extends Model
{
    use HasFactory;

    protected $table = 'meta_capi_settings';

    protected $guarded = [];

    protected $casts = [
        'is_enabled' => 'boolean',
        'auto_send_on_lead_create' => 'boolean',
        'auto_send_on_lead_qualify' => 'boolean',
        'auto_send_on_appointment' => 'boolean',
        'auto_send_on_deal_won' => 'boolean',
        'last_event_sent_at' => 'datetime',
    ];

    /**
     * Get or create the active singleton settings row
     */
    public static function getActive(): self
    {
        $setting = static::first();
        if (!$setting) {
            $setting = static::create([
                'dataset_id' => env('META_CAPI_DATASET_ID', '4351367071769310'),
                'access_token' => env('META_CAPI_ACCESS_TOKEN', 'EAAPaPUEoF3oBS8w0pOOcZA5TsVCd5HNzmp4QvLpZBxh3N3Ulr4AvoaL3ZCnZCDMtVMHLYJ6LLBYksVFCVN6Hzuzv4ma93SZCjR35LrZCR5op629470rnJsdk6dKTDFIQvJqJPK1o2iOpyQuqZCP27R99VYsSMKZC8G0zVZAK4Q0HU2Egnee477BetWZB4yiTefSwZDZD'),
                'api_version' => env('META_CAPI_API_VERSION', 'v26.0'),
                'is_enabled' => env('META_CAPI_ENABLED', true),
                'test_event_code' => env('META_CAPI_TEST_CODE', null),
                'auto_send_on_lead_create' => true,
                'auto_send_on_lead_qualify' => true,
                'auto_send_on_appointment' => true,
                'auto_send_on_deal_won' => true,
            ]);
        }
        return $setting;
    }
}
