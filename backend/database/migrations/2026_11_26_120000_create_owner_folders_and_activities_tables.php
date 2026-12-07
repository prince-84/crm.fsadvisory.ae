<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('owner_folders')) {
            Schema::create('owner_folders', function (Blueprint $table) {
                $table->id();
                $table->string('name');
                $table->string('file_name')->nullable();
                $table->string('assigned_to')->nullable();
                $table->string('created_by')->nullable();
                $table->integer('total_records')->default(0);
                $table->timestamps();
                $table->softDeletes();
            });
        }

        Schema::table('owner_records', function (Blueprint $table) {
            if (!Schema::hasColumn('owner_records', 'folder_id')) {
                $table->unsignedBigInteger('folder_id')->nullable()->after('id')->index();
            }
            if (!Schema::hasColumn('owner_records', 'call_outcome')) {
                $table->string('call_outcome')->nullable()->after('status');
            }
        });

        if (!Schema::hasTable('owner_activities')) {
            Schema::create('owner_activities', function (Blueprint $table) {
                $table->id();
                $table->unsignedBigInteger('owner_record_id')->index();
                $table->string('user_name')->nullable();
                $table->string('type')->default('call'); // call, note, status_change, conversion
                $table->string('call_outcome')->nullable(); // Answered, Unanswered, Callback, Follow-up, Interested, Not Interested, Wrong Number, DNC
                $table->text('description')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('owner_activities');

        Schema::table('owner_records', function (Blueprint $table) {
            if (Schema::hasColumn('owner_records', 'call_outcome')) {
                $table->dropColumn('call_outcome');
            }
            if (Schema::hasColumn('owner_records', 'folder_id')) {
                $table->dropColumn('folder_id');
            }
        });

        Schema::dropIfExists('owner_folders');
    }
};
