<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class OwnerActivity extends Model
{
    use HasFactory;

    protected $table = 'owner_activities';
    protected $guarded = [];

    public function ownerRecord()
    {
        return $this->belongsTo(OwnerRecord::class, 'owner_record_id');
    }
}
