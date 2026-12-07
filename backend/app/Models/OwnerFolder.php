<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class OwnerFolder extends Model
{
    use HasFactory, SoftDeletes;

    protected $table = 'owner_folders';
    protected $guarded = [];

    public function records()
    {
        return $this->hasMany(OwnerRecord::class, 'folder_id');
    }
}
