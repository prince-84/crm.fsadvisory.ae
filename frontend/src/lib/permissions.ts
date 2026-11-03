'use client';

import { fetchApi } from './api';

export interface UserPermissionProfile {
  id: number;
  name: string;
  email: string;
  role: string;
  department: string | null;
  permissions: string[] | null;
  is_active: boolean;
}

// Default bootstrap user profile for Faraz Shafi (Executive Management / Super Admin)
export const DEFAULT_CRM_USER: UserPermissionProfile = {
  id: 1,
  name: 'Faraz Shafi',
  email: 'faraz@fsadvisory.ae',
  role: 'Super Admin',
  department: 'Executive Management',
  permissions: ['*'],
  is_active: true,
};

/**
 * Determine if a user profile represents an executive, founder, CEO, or Super Admin.
 * Super users automatically bypass all granular permission restrictions.
 */
export function isSuperUser(user: UserPermissionProfile | null | undefined): boolean {
  if (!user) return false;
  const role = (user.role || '').toLowerCase();
  const name = (user.name || '').toLowerCase();
  const email = (user.email || '').toLowerCase();

  // 1. Role keywords for full system authority
  if (
    role.includes('admin') ||
    role.includes('ceo') ||
    role.includes('director') ||
    role.includes('founder') ||
    role.includes('owner') ||
    role.includes('executive')
  ) {
    return true;
  }

  // 2. Named accounts with full master authority
  if (email === 'faraz@fsadvisory.ae' || name.includes('faraz')) {
    return true;
  }

  // 3. Explicit wildcard permission
  const perms = user.permissions || [];
  if (perms.includes('*')) {
    return true;
  }

  return false;
}

/**
 * Retrieve current user from localStorage.
 */
export function getCurrentUser(): UserPermissionProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('crm_user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.name) return null;

    // Auto-heal permissions if user is CEO / Super Admin but cached without wildcard
    if (isSuperUser(parsed)) {
      if (!parsed.permissions || !parsed.permissions.includes('*')) {
        parsed.permissions = ['*'];
        localStorage.setItem('crm_user', JSON.stringify(parsed));
      }
    }

    return parsed;
  } catch {
    return null;
  }
}

/**
 * Check if current user has a specific granular permission key.
 * Super Admin, CEO, or '*' wildcard automatically passes all checks.
 */
export function hasPermission(permissionKey: string): boolean {
  const user = getCurrentUser();
  if (!user) return false;
  if (isSuperUser(user)) return true;
  const perms = user.permissions || [];
  if (perms.includes('*')) return true;

  // Direct match
  if (perms.includes(permissionKey)) return true;

  // 1. Permission Hierarchy & Parent Inheritance:
  // Having child, management, or bulk actions inherently grants base view permission
  if (permissionKey === 'leads.view') {
    if (
      perms.includes('leads.view_all') ||
      perms.includes('leads.filter_agent') ||
      perms.includes('leads.assign') ||
      perms.includes('leads.reassign') ||
      perms.includes('leads.export') ||
      perms.includes('leads.import') ||
      perms.includes('lead_pool.view')
    ) {
      return true;
    }
  }

  if (permissionKey === 'lead_pool.view') {
    if (
      perms.includes('lead_pool.view_all') ||
      perms.includes('lead_pool.assign') ||
      perms.includes('lead_pool.claim') ||
      perms.includes('lead_pool.import') ||
      perms.includes('lead_pool.export')
    ) {
      return true;
    }
  }

  if (permissionKey === 'deals.view') {
    if (
      perms.includes('deals.create') ||
      perms.includes('deals.edit') ||
      perms.includes('deals.delete') ||
      perms.includes('deals.bulk_delete')
    ) {
      return true;
    }
  }

  if (permissionKey === 'owner_data.view') {
    if (
      perms.includes('owner_data.create') ||
      perms.includes('owner_data.edit') ||
      perms.includes('owner_data.delete') ||
      perms.includes('owner_data.import') ||
      perms.includes('owner_data.export') ||
      perms.includes('owner_data.claim') ||
      perms.includes('owner_data.assign')
    ) {
      return true;
    }
  }

  if (permissionKey === 'queue.view') {
    if (
      perms.includes('queue.update_status') ||
      perms.includes('queue.calendar') ||
      perms.includes('queue.bulk_delete')
    ) {
      return true;
    }
  }

  if (permissionKey === 'whatsapp.view') {
    if (
      perms.includes('whatsapp.send_messages') ||
      perms.includes('whatsapp.send_voice') ||
      perms.includes('whatsapp.manage_channels')
    ) {
      return true;
    }
  }

  // 2. Real estate sales baseline fallback: All active working agents and staff have core view access
  if (permissionKey === 'leads.view' || permissionKey === 'lead_pool.view') {
    const roleLower = (user.role || '').toLowerCase();
    const deptLower = (user.department || '').toLowerCase();
    if (
      roleLower.includes('agent') ||
      roleLower.includes('consultant') ||
      roleLower.includes('advisor') ||
      roleLower.includes('manager') ||
      roleLower.includes('coordinator') ||
      roleLower.includes('sales') ||
      roleLower.includes('telesales') ||
      roleLower.includes('property') ||
      roleLower.includes('checking') ||
      deptLower.includes('sales') ||
      deptLower.includes('marketing') ||
      deptLower.includes('commercial') ||
      (user.is_active && perms.length > 0)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Check if current user has any of the given permission keys.
 */
export function hasAnyPermission(permissionKeys: string[]): boolean {
  return permissionKeys.some((k) => hasPermission(k));
}

/**
 * Refresh user profile and permissions from backend via authenticated fetchApi and sync with localStorage.
 */
export async function refreshCurrentUser(): Promise<UserPermissionProfile | null> {
  try {
    const data = await fetchApi('/auth/me');
    if (data && data.success && data.user) {
      const isSuper = isSuperUser(data.user);
      const perms = isSuper ? ['*'] : (data.user.permissions || []);
      const updated: UserPermissionProfile = {
        id: data.user.id,
        name: data.user.name,
        email: data.user.email,
        role: data.user.role,
        department: data.user.department,
        permissions: perms,
        is_active: data.user.is_active,
      };
      localStorage.setItem('crm_user', JSON.stringify(updated));
      window.dispatchEvent(new Event('crm_user_updated'));
      return updated;
    }
  } catch (e) {
    console.error('Failed to refresh permissions', e);
  }
  return getCurrentUser();
}
