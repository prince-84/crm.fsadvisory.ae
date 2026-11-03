<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // 1. Create meta_capi_settings table
        if (!Schema::hasTable('meta_capi_settings')) {
            Schema::create('meta_capi_settings', function (Blueprint $table) {
                $table->id();
                $table->string('dataset_id')->default('4351367071769310');
                $table->text('access_token')->nullable();
                $table->string('api_version')->default('v26.0');
                $table->boolean('is_enabled')->default(true);
                $table->string('test_event_code')->nullable();
                $table->boolean('auto_send_on_lead_create')->default(true);
                $table->boolean('auto_send_on_lead_qualify')->default(true);
                $table->boolean('auto_send_on_appointment')->default(true);
                $table->boolean('auto_send_on_deal_won')->default(true);
                $table->timestamp('last_event_sent_at')->nullable();
                $table->string('last_event_status')->nullable();
                $table->text('last_event_response')->nullable();
                $table->timestamps();
            });

            // Seed initial row with default values
            DB::table('meta_capi_settings')->insert([
                'dataset_id' => '4351367071769310',
                'access_token' => 'EAAPaPUEoF3oBS8w0pOOcZA5TsVCd5HNzmp4QvLpZBxh3N3Ulr4AvoaL3ZCnZCDMtVMHLYJ6LLBYksVFCVN6Hzuzv4ma93SZCjR35LrZCR5op629470rnJsdk6dKTDFIQvJqJPK1o2iOpyQuqZCP27R99VYsSMKZC8G0zVZAK4Q0HU2Egnee477BetWZB4yiTefSwZDZD',
                'api_version' => 'v26.0',
                'is_enabled' => true,
                'test_event_code' => null,
                'auto_send_on_lead_create' => true,
                'auto_send_on_lead_qualify' => true,
                'auto_send_on_appointment' => true,
                'auto_send_on_deal_won' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        // 2. Add Meta CAPI tracking identifiers to contacts table
        Schema::table('contacts', function (Blueprint $table) {
            if (!Schema::hasColumn('contacts', 'meta_lead_id')) {
                $table->string('meta_lead_id')->nullable()->after('utm_content')->index();
            }
            if (!Schema::hasColumn('contacts', 'fbc')) {
                $table->string('fbc')->nullable()->after('meta_lead_id');
            }
            if (!Schema::hasColumn('contacts', 'fbp')) {
                $table->string('fbp')->nullable()->after('fbc');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('meta_capi_settings');

        Schema::table('contacts', function (Blueprint $table) {
            if (Schema::hasColumn('contacts', 'meta_lead_id')) {
                $table->dropColumn('meta_lead_id');
            }
            if (Schema::hasColumn('contacts', 'fbc')) {
                $table->dropColumn('fbc');
            }
            if (Schema::hasColumn('contacts', 'fbp')) {
                $table->dropColumn('fbp');
            }
        });
    }
};
