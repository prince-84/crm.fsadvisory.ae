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
            if (!Schema::hasColumn('contacts', 'qualified_by')) {
                $table->string('qualified_by')->nullable()->after('assigned_to');
            }
            if (!Schema::hasColumn('contacts', 'qualified_at')) {
                $table->timestamp('qualified_at')->nullable()->after('qualified_by');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            if (Schema::hasColumn('contacts', 'qualified_at')) {
                $table->dropColumn('qualified_at');
            }
            if (Schema::hasColumn('contacts', 'qualified_by')) {
                $table->dropColumn('qualified_by');
            }
        });
    }
};
