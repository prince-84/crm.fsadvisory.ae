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
        Schema::table('users', function (Blueprint $table) {
            $table->string('smtp_host')->nullable()->after('api_token_last_used_at');
            $table->unsignedInteger('smtp_port')->nullable()->after('smtp_host');
            $table->string('smtp_scheme')->nullable()->after('smtp_port');
            $table->string('smtp_username')->nullable()->after('smtp_scheme');
            $table->text('smtp_password')->nullable()->after('smtp_username');
            $table->string('smtp_from_name')->nullable()->after('smtp_password');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'smtp_host',
                'smtp_port',
                'smtp_scheme',
                'smtp_username',
                'smtp_password',
                'smtp_from_name',
            ]);
        });
    }
};
