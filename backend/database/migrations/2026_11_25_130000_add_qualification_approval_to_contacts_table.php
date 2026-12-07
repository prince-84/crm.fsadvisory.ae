<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            if (!Schema::hasColumn('contacts', 'qualification_status')) {
                $table->string('qualification_status')->nullable()->after('qualified_at');
            }
            if (!Schema::hasColumn('contacts', 'pending_qualification_data')) {
                $table->json('pending_qualification_data')->nullable()->after('qualification_status');
            }
            if (!Schema::hasColumn('contacts', 'rejection_reason')) {
                $table->text('rejection_reason')->nullable()->after('pending_qualification_data');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            if (Schema::hasColumn('contacts', 'rejection_reason')) {
                $table->dropColumn('rejection_reason');
            }
            if (Schema::hasColumn('contacts', 'pending_qualification_data')) {
                $table->dropColumn('pending_qualification_data');
            }
            if (Schema::hasColumn('contacts', 'qualification_status')) {
                $table->dropColumn('qualification_status');
            }
        });
    }
};
