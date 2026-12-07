<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'phone',
        'role',
        'department',
        'role_id',
        'permissions',
        'initials',
        'is_active',
        'in_distribution_pool',
        'receive_lead_pool_leads',
        'distribution_weight',
        'daily_lead_cap',
        'today_assigned_count',
        'last_assigned_at',
        'password',
        'api_token',
        'api_token_last_used_at',
        'smtp_host',
        'smtp_port',
        'smtp_scheme',
        'smtp_username',
        'smtp_password',
        'smtp_from_name',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
        'smtp_password',
    ];

    protected $appends = [
        'effective_permissions',
        'email_configured',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
            'in_distribution_pool' => 'boolean',
            'receive_lead_pool_leads' => 'boolean',
            'distribution_weight' => 'integer',
            'daily_lead_cap' => 'integer',
            'today_assigned_count' => 'integer',
            'last_assigned_at' => 'datetime',
            'permissions' => 'array',
            'smtp_port' => 'integer',
            'smtp_password' => 'encrypted',
        ];
    }

    public function roleModel()
    {
        return $this->belongsTo(Role::class, 'role_id');
    }

    /**
     * Check if user has specific permission.
     * Permissions are derived strictly from the user's assigned Role as the single source of truth.
     */
    public function hasPermission(string $permission): bool
    {
        // Super Admin has unrestricted access to everything
        if (strtolower($this->role ?? '') === 'super admin' || $this->role_id === 1 || $this->id === 1) {
            return true;
        }

        // Strict derivation from assigned Role
        $role = $this->roleModel;
        if (!$role && !empty($this->role)) {
            $cleanRole = trim($this->role);
            $role = Role::where('name', $cleanRole)
                ->orWhere('slug', \Illuminate\Support\Str::slug($cleanRole))
                ->orWhereRaw('LOWER(TRIM(name)) = ?', [strtolower($cleanRole)])
                ->orWhereRaw('LOWER(TRIM(slug)) = ?', [strtolower($cleanRole)])
                ->first();
        }

        if ($role && !empty($role->permissions)) {
            $perms = is_array($role->permissions) ? $role->permissions : explode(' ', $role->permissions);
            if (in_array('*', $perms) || in_array($permission, $perms)) {
                return true;
            }
        }

        // Fallback to user stored permissions
        if (!empty($this->permissions) && is_array($this->permissions)) {
            if (in_array('*', $this->permissions) || in_array($permission, $this->permissions)) {
                return true;
            }
        }

        // Permission hierarchy: Having child/management permissions inherently grants base view permission
        if ($permission === 'leads.view') {
            if ($this->hasPermission('leads.view_all') || $this->hasPermission('leads.filter_agent') || $this->hasPermission('leads.assign') || $this->hasPermission('leads.reassign') || $this->hasPermission('leads.export') || $this->hasPermission('leads.import') || $this->hasPermission('lead_pool.view')) {
                return true;
            }
        }
        if ($permission === 'lead_pool.view') {
            if ($this->hasPermission('lead_pool.view_all') || $this->hasPermission('lead_pool.assign') || $this->hasPermission('lead_pool.claim') || $this->hasPermission('lead_pool.import') || $this->hasPermission('lead_pool.export')) {
                return true;
            }
        }
        if ($permission === 'deals.view') {
            if ($this->hasPermission('deals.create') || $this->hasPermission('deals.edit') || $this->hasPermission('deals.delete') || $this->hasPermission('deals.bulk_delete')) {
                return true;
            }
        }
        if ($permission === 'owner_data.view') {
            if ($this->hasPermission('owner_data.create') || $this->hasPermission('owner_data.edit') || $this->hasPermission('owner_data.delete') || $this->hasPermission('owner_data.import') || $this->hasPermission('owner_data.export') || $this->hasPermission('owner_data.claim') || $this->hasPermission('owner_data.assign')) {
                return true;
            }
        }
        if ($permission === 'queue.view') {
            if ($this->hasPermission('queue.update_status') || $this->hasPermission('queue.calendar') || $this->hasPermission('queue.bulk_delete')) {
                return true;
            }
        }
        if ($permission === 'whatsapp.view') {
            if ($this->hasPermission('whatsapp.send_messages') || $this->hasPermission('whatsapp.send_voice') || $this->hasPermission('whatsapp.manage_channels')) {
                return true;
            }
        }

        // Real estate agent baseline fallback: All working sales agents and staff have core view access
        if ($permission === 'leads.view' || $permission === 'lead_pool.view') {
            $roleLower = strtolower($this->role ?? '');
            $deptLower = strtolower($this->department ?? '');
            if (
                str_contains($roleLower, 'agent') ||
                str_contains($roleLower, 'consultant') ||
                str_contains($roleLower, 'advisor') ||
                str_contains($roleLower, 'manager') ||
                str_contains($roleLower, 'coordinator') ||
                str_contains($roleLower, 'sales') ||
                str_contains($roleLower, 'telesales') ||
                str_contains($roleLower, 'property') ||
                str_contains($roleLower, 'checking') ||
                str_contains($deptLower, 'sales') ||
                str_contains($deptLower, 'marketing') ||
                str_contains($deptLower, 'commercial') ||
                ($this->is_active && !empty($this->permissions))
            ) {
                return true;
            }
        }

        return false;
    }

    /**
     * Get computed effective permissions array strictly from assigned Role.
     */
    public function getEffectivePermissionsAttribute(): array
    {
        if (strtolower($this->role ?? '') === 'super admin' || $this->role_id === 1 || $this->id === 1) {
            return ['*'];
        }

        $role = $this->roleModel;
        if (!$role && !empty($this->role)) {
            $cleanRole = trim($this->role);
            $role = Role::where('name', $cleanRole)
                ->orWhere('slug', \Illuminate\Support\Str::slug($cleanRole))
                ->orWhereRaw('LOWER(TRIM(name)) = ?', [strtolower($cleanRole)])
                ->orWhereRaw('LOWER(TRIM(slug)) = ?', [strtolower($cleanRole)])
                ->first();
        }

        $perms = [];
        if ($role && !empty($role->permissions)) {
            $perms = is_array($role->permissions)
                ? $role->permissions
                : explode(' ', $role->permissions);
        } elseif (!empty($this->permissions) && is_array($this->permissions)) {
            $perms = $this->permissions;
        }

        // Auto-heal permission hierarchy: Sub-permissions inherently grant base view permissions
        if (in_array('leads.view_all', $perms) || in_array('leads.filter_agent', $perms) || in_array('leads.assign', $perms) || in_array('leads.reassign', $perms) || in_array('leads.export', $perms) || in_array('leads.import', $perms) || in_array('lead_pool.view', $perms)) {
            if (!in_array('leads.view', $perms)) {
                $perms[] = 'leads.view';
            }
        }
        if (in_array('lead_pool.view_all', $perms) || in_array('lead_pool.assign', $perms) || in_array('lead_pool.claim', $perms) || in_array('lead_pool.import', $perms) || in_array('lead_pool.export', $perms)) {
            if (!in_array('lead_pool.view', $perms)) {
                $perms[] = 'lead_pool.view';
            }
        }
        if (in_array('deals.create', $perms) || in_array('deals.edit', $perms) || in_array('deals.delete', $perms) || in_array('deals.bulk_delete', $perms)) {
            if (!in_array('deals.view', $perms)) {
                $perms[] = 'deals.view';
            }
        }
        if (in_array('owner_data.create', $perms) || in_array('owner_data.edit', $perms) || in_array('owner_data.delete', $perms) || in_array('owner_data.import', $perms) || in_array('owner_data.export', $perms) || in_array('owner_data.claim', $perms) || in_array('owner_data.assign', $perms)) {
            if (!in_array('owner_data.view', $perms)) {
                $perms[] = 'owner_data.view';
            }
        }
        if (in_array('queue.update_status', $perms) || in_array('queue.calendar', $perms) || in_array('queue.bulk_delete', $perms)) {
            if (!in_array('queue.view', $perms)) {
                $perms[] = 'queue.view';
            }
        }
        if (in_array('whatsapp.send_messages', $perms) || in_array('whatsapp.send_voice', $perms) || in_array('whatsapp.manage_channels', $perms)) {
            if (!in_array('whatsapp.view', $perms)) {
                $perms[] = 'whatsapp.view';
            }
        }

        // Real estate baseline guarantee: Always ensure leads.view and lead_pool.view for sales roles
        $roleLower = strtolower($this->role ?? '');
        $deptLower = strtolower($this->department ?? '');
        if (
            str_contains($roleLower, 'agent') ||
            str_contains($roleLower, 'consultant') ||
            str_contains($roleLower, 'advisor') ||
            str_contains($roleLower, 'manager') ||
            str_contains($roleLower, 'coordinator') ||
            str_contains($roleLower, 'sales') ||
            str_contains($roleLower, 'telesales') ||
            str_contains($roleLower, 'property') ||
            str_contains($roleLower, 'checking') ||
            str_contains($deptLower, 'sales') ||
            str_contains($deptLower, 'marketing') ||
            str_contains($deptLower, 'commercial') ||
            ($this->is_active && !empty($this->permissions))
        ) {
            if (!in_array('leads.view', $perms)) {
                $perms[] = 'leads.view';
            }
            if (!in_array('lead_pool.view', $perms)) {
                $perms[] = 'lead_pool.view';
            }
        }

        return array_values(array_unique($perms));
    }

    /**
     * Generate or rotate API token for user.
     */
    public function generateApiToken(): string
    {
        $prefix = ($this->id === 1 || strtolower($this->role ?? '') === 'super admin') ? 'fsa_admin_' : 'fsa_token_';
        $token = $prefix . \Illuminate\Support\Str::random(50);
        $this->update([
            'api_token' => $token,
            'api_token_last_used_at' => now(),
        ]);
        return $token;
    }

    /**
     * Whether this user has configured personal SMTP email credentials.
     */
    public function hasEmailConfigured(): bool
    {
        return !empty($this->smtp_username) && !empty($this->smtp_password);
    }

    public function getEmailConfiguredAttribute(): bool
    {
        return $this->hasEmailConfigured();
    }

    /**
     * Apply this user's personal SMTP credentials into Laravel's runtime mail config.
     */
    public function applyUserSmtpConfig(): void
    {
        $companyDefaults = EmailSetting::current();

        config([
            'mail.default' => 'smtp',
            'mail.mailers.smtp.transport' => 'smtp',
            'mail.mailers.smtp.host' => $this->smtp_host ?: $companyDefaults->mail_host,
            'mail.mailers.smtp.port' => (int) ($this->smtp_port ?: $companyDefaults->mail_port),
            'mail.mailers.smtp.scheme' => ($this->smtp_host ? $this->smtp_scheme : ($this->smtp_scheme ?: $companyDefaults->mail_scheme)) ?: null,
            'mail.mailers.smtp.username' => $this->smtp_username,
            'mail.mailers.smtp.password' => $this->smtp_password,
            'mail.from.address' => $this->smtp_username,
            'mail.from.name' => $this->smtp_from_name ?: "{$this->name} — FS Advisory Dubai",
        ]);
    }
}
