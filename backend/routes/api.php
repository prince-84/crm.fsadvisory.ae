<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\ContactController;
use App\Http\Controllers\Api\OpportunityController;
use App\Http\Controllers\Api\QueueController;
use App\Http\Controllers\Api\ActivityController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\SlaController;
use App\Http\Controllers\Api\PortalController;
use App\Http\Controllers\Api\AiController;
use App\Http\Controllers\Api\SettingsController;
use App\Http\Controllers\Api\LeadSourceController;
use App\Http\Controllers\Api\MasterCatalogController;
use App\Http\Controllers\Api\ImportController;
use App\Http\Controllers\Api\UserController;
use App\Http\Controllers\Api\CallRecordingController;
use App\Http\Controllers\Api\WhatsAppController;
use App\Http\Controllers\Api\OwnerDataController;
use App\Http\Controllers\Api\RoleController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\LeadDistributionController;
use App\Http\Controllers\Api\EmailSettingsController;
use App\Http\Controllers\Api\AppointmentController;
use App\Http\Controllers\Api\DepartmentController;
use App\Http\Controllers\Api\TableColumnSettingController;
use App\Http\Controllers\Api\MetaCapiController;

// Public Auth routes
Route::post('/auth/login', [AuthController::class, 'login']);
Route::post('/auth/register', [AuthController::class, 'register']);
Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword']);

// Public Integration Webhooks (PBX & Messaging Webhooks)
Route::any('/3cx/lookup', [CallRecordingController::class, 'contactLookup']);
Route::post('/3cx/call-event', [CallRecordingController::class, 'handle3cxWebhook']);
Route::post('/3cx/webhook', [CallRecordingController::class, 'handle3cxWebhook']);
Route::post('/3cx/upload-recording', [CallRecordingController::class, 'uploadRecording']);
Route::get('/3cx/recordings/{id}/stream', [CallRecordingController::class, 'streamAudio']);
Route::post('/whatsapp/webhook', [WhatsAppController::class, 'webhook']);
Route::post('/whatsapp/sync-phone-data', [WhatsAppController::class, 'syncPhoneData']);
Route::post('/whatsapp/sync-qr', [WhatsAppController::class, 'syncQr']);
Route::get('/whatsapp/media/{filename}', [WhatsAppController::class, 'serveMedia'])->where('filename', '.*');
Route::get('/whatsapp/messages/{id}/media', [WhatsAppController::class, 'streamMessageMedia']);
// Global Table Column Persistence Settings (Cross-User & Cross-Browser)
Route::get('/table-columns/{table}', [TableColumnSettingController::class, 'getSettings']);
Route::post('/table-columns/{table}', [TableColumnSettingController::class, 'saveSettings']);

// ==========================================
// PROTECTED CRM ROUTES (Requires Bearer Token or API Key)
// ==========================================
Route::middleware(['crm.auth'])->group(function () {
    Route::get('/auth/me', [AuthController::class, 'me']);

    // User & Permissions routes
    Route::get('/users/sales-managers', [UserController::class, 'salesManagers']);
    Route::get('/users', [UserController::class, 'index']);
    Route::post('/users', [UserController::class, 'store']);
    Route::post('/users/force-logout-all', [UserController::class, 'forceLogoutAll']);
    Route::post('/users/{id}/force-logout', [UserController::class, 'forceLogoutUser']);
    Route::put('/users/{id}', [UserController::class, 'update']);
    Route::delete('/users/{id}', [UserController::class, 'destroy']);
    Route::put('/users/{id}/permissions', [UserController::class, 'updatePermissions']);
    Route::post('/users/{id}/activate', [UserController::class, 'activate']);

    // Role Management & Permissions Matrix
    Route::get('/roles', [RoleController::class, 'index']);
    Route::post('/roles', [RoleController::class, 'store']);
    Route::put('/roles/{id}', [RoleController::class, 'update']);
    Route::delete('/roles/{id}', [RoleController::class, 'destroy']);
    Route::get('/permissions/matrix', [RoleController::class, 'permissionsMatrix']);

    // Department Management CRUD
    Route::get('/departments', [DepartmentController::class, 'index']);
    Route::post('/departments', [DepartmentController::class, 'store']);
    Route::put('/departments/{id}', [DepartmentController::class, 'update']);
    Route::delete('/departments/{id}', [DepartmentController::class, 'destroy']);

    // Lead Pool Contacts CRUD & Assignment
    Route::get('/contacts', [ContactController::class, 'index']);
    Route::get('/contacts/upcoming-alerts', [ContactController::class, 'upcomingAlerts']);
    Route::get('/follow-ups', [ContactController::class, 'followUps']);
    Route::post('/contacts/{id}/reschedule-followup', [ContactController::class, 'rescheduleFollowUp']);
    Route::post('/contacts', [ContactController::class, 'store']);
    Route::post('/webhooks/leads', [ContactController::class, 'store']);
    Route::post('/contacts/bulk-assign', [ContactController::class, 'bulkAssign']);
    Route::post('/contacts/bulk-claim', [ContactController::class, 'bulkClaim']);
    Route::post('/contacts/bulk-delete', [ContactController::class, 'bulkDelete']);
    Route::post('/contacts/bulk-restore', [ContactController::class, 'bulkRestore']);
    Route::post('/contacts/bulk-force-delete', [ContactController::class, 'bulkForceDelete']);
    Route::post('/contacts/import-preview', [ImportController::class, 'preview']);
    Route::post('/contacts/import-execute', [ImportController::class, 'execute']);
    Route::get('/contacts/{id}', [ContactController::class, 'show']);
    Route::put('/contacts/{id}', [ContactController::class, 'update']);
    Route::post('/contacts/{id}/claim', [ContactController::class, 'claim']);
    Route::post('/contacts/{id}/reassign', [ContactController::class, 'reassign']);
    Route::post('/contacts/{id}/qualify-handover', [ContactController::class, 'qualifyHandover']);
    Route::post('/contacts/{id}/confirm-handover', [ContactController::class, 'confirmHandover']);
    Route::post('/contacts/{id}/reject-handover', [ContactController::class, 'rejectHandover']);
    Route::post('/contacts/{id}/snooze-followup', [ContactController::class, 'snoozeFollowUp']);
    Route::delete('/contacts/{id}', [ContactController::class, 'destroy']);
    Route::post('/contacts/{id}/restore', [ContactController::class, 'restore']);
    Route::delete('/contacts/{id}/force', [ContactController::class, 'forceDelete']);

    // Calling Desk / Queue
    Route::get('/queue', [QueueController::class, 'index']);
    Route::post('/queue/bulk-delete', [QueueController::class, 'bulkDelete']);

    // Opportunities & Pipelines
    Route::get('/opportunities', [OpportunityController::class, 'index']);
    Route::get('/opportunities/stages', [OpportunityController::class, 'getStages']);
    Route::post('/opportunities', [OpportunityController::class, 'store']);
    Route::post('/opportunities/bulk-delete', [OpportunityController::class, 'bulkDelete']);
    Route::get('/opportunities/{id}', [OpportunityController::class, 'show']);
    Route::put('/opportunities/{id}', [OpportunityController::class, 'update']);
    Route::post('/opportunities/{id}/update', [OpportunityController::class, 'update']);
    Route::delete('/opportunities/{id}', [OpportunityController::class, 'destroy']);
    Route::post('/opportunities/{id}/qualify', [OpportunityController::class, 'qualify']);
    Route::post('/opportunities/{id}/qualify-seller', [OpportunityController::class, 'qualifySeller']);
    Route::post('/opportunities/{id}/qualify-landlord', [OpportunityController::class, 'qualifyLandlord']);
    Route::post('/opportunities/{id}/qualify-tenant', [OpportunityController::class, 'qualifyTenant']);
    Route::post('/opportunities/{id}/handover', [OpportunityController::class, 'handover']);
    Route::put('/opportunities/{id}/stage', [OpportunityController::class, 'updateStage']);
    Route::post('/opportunities/{id}/release-to-bank', [OpportunityController::class, 'releaseToBank']);
    Route::post('/opportunities/{id}/send-email', [OpportunityController::class, 'sendEmail']);

    // Appointments & Viewings
    Route::get('/appointments', [AppointmentController::class, 'index']);
    Route::post('/appointments', [AppointmentController::class, 'store']);
    Route::get('/appointments/{id}', [AppointmentController::class, 'show']);
    Route::put('/appointments/{id}', [AppointmentController::class, 'update']);
    Route::patch('/appointments/{id}/status', [AppointmentController::class, 'updateStatus']);
    Route::delete('/appointments/{id}', [AppointmentController::class, 'destroy']);

    // Activity Logs
    Route::get('/activities', [ActivityController::class, 'index']);
    Route::get('/activities/calling-summary', [ActivityController::class, 'callingSummary']);
    Route::post('/activities', [ActivityController::class, 'store']);

    // Call Recordings
    Route::get('/recordings', [CallRecordingController::class, 'index']);
    Route::delete('/recordings/clear-all', [CallRecordingController::class, 'clearAll']);
    Route::post('/recordings/clear-all', [CallRecordingController::class, 'clearAll']);
    Route::post('/recordings/sync-3cx', [CallRecordingController::class, 'sync3cx']);
    Route::post('/recordings/scan-server', [CallRecordingController::class, 'scanServerRecordings']);
    Route::post('/recordings/reseed', [CallRecordingController::class, 'reseedRecordings']);
    Route::post('/recordings/{id}/attach-audio', [CallRecordingController::class, 'attachAudio']);
    Route::post('/3cx/import-csv', [CallRecordingController::class, 'import3cxCsv']);

    // WhatsApp Wazzup-Style Integration Routes
    Route::get('/whatsapp/channels', [WhatsAppController::class, 'channels']);
    Route::post('/whatsapp/channels/generate-qr', [WhatsAppController::class, 'generateQr']);
    Route::post('/whatsapp/channels/{id}/pair-confirm', [WhatsAppController::class, 'pairConfirm']);
    Route::post('/whatsapp/channels/{id}/disconnect', [WhatsAppController::class, 'disconnect']);
    Route::post('/whatsapp/messages/{id}/fetch-media', [WhatsAppController::class, 'fetchMessageMedia']);
    Route::get('/whatsapp/chats', [WhatsAppController::class, 'chats']);
    Route::post('/whatsapp/chats/start', [WhatsAppController::class, 'startChat']);
    Route::get('/whatsapp/contact-history', [WhatsAppController::class, 'contactHistory']);
    Route::get('/whatsapp/chats/{id}/messages', [WhatsAppController::class, 'getChatMessages']);
    Route::post('/whatsapp/chats/{id}/send', [WhatsAppController::class, 'sendMessage']);
    Route::post('/whatsapp/chats/{id}/update-contact-info', [WhatsAppController::class, 'updateContactInfo']);
    Route::post('/whatsapp/chats/{id}/simulate-incoming', [WhatsAppController::class, 'simulateIncoming']);
    Route::get('/whatsapp/gateway/status', [WhatsAppController::class, 'gatewayStatus']);
    Route::get('/whatsapp/gateway/qr', [WhatsAppController::class, 'gatewayQr']);
    Route::post('/whatsapp/gateway/sync', [WhatsAppController::class, 'gatewaySync']);
    Route::post('/whatsapp/gateway/logout', [WhatsAppController::class, 'gatewayLogout']);
    Route::post('/whatsapp/gateway/restart', [WhatsAppController::class, 'gatewayRestart']);

    // Reports & Analytics
    Route::get('/reports/team-performance', [ReportController::class, 'teamPerformance']);
    Route::get('/reports/analytics', [ReportController::class, 'analytics']);
    Route::post('/sla/check-escalations', [SlaController::class, 'checkEscalations']);

    // Portals & AI
    Route::get('/portals', [PortalController::class, 'index']);
    Route::post('/portals/ingest', [PortalController::class, 'ingest']);
    Route::post('/opportunities/{id}/ai-predict', [AiController::class, 'predict']);

    // Settings
    Route::get('/settings', [SettingsController::class, 'getSettings']);
    Route::post('/settings', [SettingsController::class, 'saveSettings']);

    // Email & SMTP Settings
    Route::get('/settings/email', [EmailSettingsController::class, 'getEmailSettings']);
    Route::post('/settings/email', [EmailSettingsController::class, 'saveEmailSettings']);
    Route::post('/settings/email/test', [EmailSettingsController::class, 'sendTestEmail']);

    // Per-User Personal Email Settings (all authenticated users)
    Route::get('/my-email-settings', [EmailSettingsController::class, 'getMyEmailSettings']);
    Route::post('/my-email-settings', [EmailSettingsController::class, 'saveMyEmailSettings']);
    Route::post('/my-email-settings/test', [EmailSettingsController::class, 'testMyEmailSettings']);
    Route::delete('/my-email-settings', [EmailSettingsController::class, 'clearMyEmailSettings']);

    // Meta Conversions API (CAPI) Settings
    Route::get('/settings/meta-capi', [MetaCapiController::class, 'getSettings']);
    Route::post('/settings/meta-capi', [MetaCapiController::class, 'updateSettings']);
    Route::post('/settings/meta-capi/test', [MetaCapiController::class, 'sendTestEvent']);

    // Lead Sources & Sub-Sources CRUD
    Route::get('/lead-sources', [LeadSourceController::class, 'index']);
    Route::post('/lead-sources', [LeadSourceController::class, 'store']);
    Route::put('/lead-sources/{id}', [LeadSourceController::class, 'update']);
    Route::delete('/lead-sources/{id}', [LeadSourceController::class, 'destroy']);
    Route::post('/lead-sources/{sourceId}/sub-sources', [LeadSourceController::class, 'storeSubSource']);
    Route::put('/lead-sub-sources/{id}', [LeadSourceController::class, 'updateSubSource']);
    Route::delete('/lead-sub-sources/{id}', [LeadSourceController::class, 'destroySubSource']);

    // Master Catalogs CRUD (Developers, Projects, Property Types, Communities, Opportunity Types)
    Route::get('/catalog/developers', [MasterCatalogController::class, 'getDevelopers']);
    Route::post('/catalog/developers', [MasterCatalogController::class, 'storeDeveloper']);
    Route::put('/catalog/developers/{id}', [MasterCatalogController::class, 'updateDeveloper']);
    Route::delete('/catalog/developers/{id}', [MasterCatalogController::class, 'destroyDeveloper']);

    Route::get('/catalog/projects', [MasterCatalogController::class, 'getProjects']);
    Route::post('/catalog/projects', [MasterCatalogController::class, 'storeProject']);
    Route::put('/catalog/projects/{id}', [MasterCatalogController::class, 'updateProject']);
    Route::delete('/catalog/projects/{id}', [MasterCatalogController::class, 'destroyProject']);

    Route::get('/catalog/properties', [MasterCatalogController::class, 'getPropertyTypes']);
    Route::post('/catalog/properties', [MasterCatalogController::class, 'storePropertyType']);
    Route::put('/catalog/properties/{id}', [MasterCatalogController::class, 'updatePropertyType']);
    Route::delete('/catalog/properties/{id}', [MasterCatalogController::class, 'destroyPropertyType']);

    Route::get('/catalog/communities', [MasterCatalogController::class, 'getCommunities']);
    Route::post('/catalog/communities', [MasterCatalogController::class, 'storeCommunity']);
    Route::put('/catalog/communities/{id}', [MasterCatalogController::class, 'updateCommunity']);
    Route::delete('/catalog/communities/{id}', [MasterCatalogController::class, 'destroyCommunity']);

    Route::get('/catalog/opportunity-types', [MasterCatalogController::class, 'getOpportunityTypes']);
    Route::post('/catalog/opportunity-types', [MasterCatalogController::class, 'storeOpportunityType']);
    Route::put('/catalog/opportunity-types/{id}', [MasterCatalogController::class, 'updateOpportunityType']);
    Route::delete('/catalog/opportunity-types/{id}', [MasterCatalogController::class, 'destroyOpportunityType']);

    // Owner Data CRUD Routes
    Route::get('/owner-data', [OwnerDataController::class, 'index']);
    Route::post('/owner-data', [OwnerDataController::class, 'store']);
    Route::post('/owner-data/bulk-delete', [OwnerDataController::class, 'bulkDelete']);
    Route::post('/owner-data/bulk-assign', [OwnerDataController::class, 'bulkAssign']);
    Route::post('/owner-data/bulk-claim', [OwnerDataController::class, 'bulkClaim']);
    Route::post('/owner-data/import-preview', [OwnerDataController::class, 'preview']);
    Route::post('/owner-data/import', [OwnerDataController::class, 'import']);
    Route::get('/owner-data/categories', [OwnerDataController::class, 'getCategories']);
    Route::post('/owner-data/categories', [OwnerDataController::class, 'storeCategory']);
    Route::get('/owner-data/folders', [OwnerDataController::class, 'getFolders']);
    Route::post('/owner-data/folders/{id}/assign', [OwnerDataController::class, 'assignFolder']);
    Route::post('/owner-data/folders/assign-by-area', [OwnerDataController::class, 'assignFolderByArea']);
    Route::delete('/owner-data/folders/{id}', [OwnerDataController::class, 'deleteFolder']);
    Route::post('/owner-data/folders/delete-by-area', [OwnerDataController::class, 'deleteFolderByArea']);
    Route::get('/owner-data/{id}', [OwnerDataController::class, 'show']);
    Route::put('/owner-data/{id}', [OwnerDataController::class, 'update']);
    Route::post('/owner-data/{id}/claim', [OwnerDataController::class, 'claim']);
    Route::get('/owner-data/{id}/activities', [OwnerDataController::class, 'getActivities']);
    Route::post('/owner-data/{id}/activity', [OwnerDataController::class, 'logActivity']);
    Route::post('/owner-data/{id}/convert-to-lead', [OwnerDataController::class, 'convertToLead']);
    Route::delete('/owner-data/{id}', [OwnerDataController::class, 'destroy']);
    Route::post('/owner-data/{id}/restore', [OwnerDataController::class, 'restore']);

    // Lead Distribution & Dynamic Auto-Assignment
    Route::get('/distribution/settings', [LeadDistributionController::class, 'getSettings']);
    Route::put('/distribution/settings', [LeadDistributionController::class, 'updateSettings']);
    Route::get('/distribution/logs', [LeadDistributionController::class, 'getLogs']);
    Route::delete('/distribution/logs', [LeadDistributionController::class, 'clearLogs']);
    Route::post('/distribution/agent/{id}/toggle', [LeadDistributionController::class, 'toggleAgentPool']);
    Route::post('/distribution/agent/{id}/toggle-lead-pool', [LeadDistributionController::class, 'toggleAgentLeadPool']);
    Route::post('/distribution/agent/{id}/config', [LeadDistributionController::class, 'updateAgentConfig']);
    Route::post('/distribution/run/lead-pool', [LeadDistributionController::class, 'runLeadPoolDistribution']);
    Route::post('/distribution/run/owner-data', [LeadDistributionController::class, 'runOwnerDataDistribution']);
    Route::post('/distribution/process-idle-leads', [LeadDistributionController::class, 'processIdleLeads']);
    Route::post('/distribution/reset-counters', [LeadDistributionController::class, 'resetTodayCounters']);
});

