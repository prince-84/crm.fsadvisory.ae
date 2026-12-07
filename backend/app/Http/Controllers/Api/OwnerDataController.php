<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\OwnerRecord;
use App\Models\OwnerFolder;
use App\Models\OwnerActivity;
use App\Models\OwnerCategory;
use App\Models\Contact;
use App\Models\Opportunity;
use App\Models\Activity;
use App\Models\Community;
use App\Models\Project;
use App\Models\PropertyType;
use App\Models\User;
use App\Services\LeadDistributionService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class OwnerDataController extends Controller
{
    /**
     * Clear cached stats, filter options, categories, and smart folders when data changes.
     */
    public static function clearOwnerCache()
    {
        Cache::forget('owner_data_kpi_stats');
        Cache::forget('owner_data_filter_options');
        Cache::forget('owner_data_categories');
        Cache::forget('owner_data_smart_folders');
    }

    /**
     * Get all available categories (including future dynamically added categories).
     */
    public function getCategories()
    {
        $cats = Cache::remember('owner_data_categories', 300, function () {
            $dbCats = OwnerCategory::where('is_active', true)->orderBy('sort_order')->orderBy('name')->pluck('name');
            $recordCats = OwnerRecord::select('category')
                ->whereNotNull('category')
                ->where('category', '!=', '')
                ->distinct()
                ->pluck('category');

            return $dbCats->merge($recordCats)->push('Business Executives')->unique()->values();
        });

        return response()->json([
            'success' => true,
            'categories' => $cats,
        ]);
    }

    /**
     * Dynamically create a new owner category for future expansion.
     */
    public function storeCategory(Request $request)
    {
        $request->validate([
            'name' => 'required|string|max:255',
        ]);

        $catName = trim($request->name);
        $category = OwnerCategory::firstOrCreate(
            ['name' => $catName],
            ['is_active' => true, 'sort_order' => 0]
        );

        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => "Category '{$catName}' added successfully!",
            'category' => $category,
        ]);
    }

    /**
     * Get community/area smart folders summary with record counts and statistics.
     */
    public function getFolders(Request $request)
    {
        $search = trim($request->get('search', ''));
        $authUser = $request->user();
        $roleLower = strtolower($authUser->role ?? '');
        $isSuper = $authUser && (
            $authUser->is_super_user ||
            in_array($roleLower, ['superadmin', 'admin', 'manager', 'sales manager', 'sales_manager']) ||
            $authUser->hasPermission('owner_data.view_all') ||
            $authUser->hasPermission('*')
        );

        // 1. Uploaded Folders (Created automatically when Excel/CSV is uploaded)
        $uploadedFoldersQuery = OwnerFolder::withCount([
            'records as total_properties',
            'records as total_assigned' => fn($q) => $q->whereNotNull('assigned_to')->where('assigned_to', '!=', '')->where('assigned_to', '!=', 'Unassigned'),
            'records as total_unassigned' => fn($q) => $q->where(fn($sub) => $sub->whereNull('assigned_to')->orWhere('assigned_to', '')->orWhere('assigned_to', 'Unassigned')),
            'records as converted_count' => fn($q) => $q->where('status', 'converted'),
        ])->latest('created_at');

        if (!$isSuper && $authUser) {
            $userName = $authUser->name;
            $uploadedFoldersQuery->where(function ($q) use ($userName) {
                $q->where('assigned_to', $userName)
                  ->orWhereHas('records', fn($rq) => $rq->where('assigned_to', $userName));
            });
        }

        $uploadedFolders = $uploadedFoldersQuery->get()
            ->filter(fn($f) => (int)$f->total_properties > 0)
            ->map(function ($f) {
            return [
                'folder_id' => $f->id,
                'area_name' => $f->name,
                'file_name' => $f->file_name,
                'assigned_to' => $f->assigned_to,
                'created_by' => $f->created_by,
                'is_uploaded_folder' => true,
                'is_unassigned_area' => false,
                'total_properties' => (int)$f->total_properties,
                'total_owners' => (int)$f->total_properties,
                'total_assigned' => (int)$f->total_assigned,
                'total_unassigned' => (int)$f->total_unassigned,
                'converted_count' => (int)$f->converted_count,
                'total_buildings' => 0,
                'latest_updated_at' => $f->updated_at?->toIso8601String(),
                'created_at' => $f->created_at?->toIso8601String(),
            ];
        });

        // 2. Legacy Community / Area Folders for un-foldered records (folder_id IS NULL)
        $areaFolders = Cache::remember('owner_data_smart_folders', 300, function () {
            $areasData = OwnerRecord::whereNull('folder_id')->selectRaw("
                area,
                COUNT(*) as total_properties,
                COUNT(DISTINCT owner_name) as total_owners,
                COUNT(CASE WHEN assigned_to IS NOT NULL AND assigned_to != '' AND assigned_to != 'Unassigned' THEN 1 END) as total_assigned,
                COUNT(CASE WHEN assigned_to IS NULL OR assigned_to = '' OR assigned_to = 'Unassigned' THEN 1 END) as total_unassigned,
                COUNT(DISTINCT building_name) as total_buildings,
                MAX(created_at) as latest_created_at,
                MAX(updated_at) as latest_updated_at
            ")
            ->groupBy('area')
            ->orderByDesc('total_properties')
            ->get();

            $grouped = [];
            foreach ($areasData as $item) {
                $rawArea = trim((string)$item->area);
                $areaName = !empty($rawArea) ? $rawArea : 'General / Unspecified Area';
                $isUnassigned = ($areaName === 'General / Unspecified Area');

                if (!isset($grouped[$areaName])) {
                    $grouped[$areaName] = [
                        'folder_id' => null,
                        'area_name' => $areaName,
                        'is_uploaded_folder' => false,
                        'is_unassigned_area' => $isUnassigned,
                        'total_properties' => (int)$item->total_properties,
                        'total_owners' => (int)$item->total_owners,
                        'total_assigned' => (int)$item->total_assigned,
                        'total_unassigned' => (int)$item->total_unassigned,
                        'total_buildings' => (int)$item->total_buildings,
                        'latest_updated_at' => $item->latest_updated_at,
                    ];
                } else {
                    $grouped[$areaName]['total_properties'] += (int)$item->total_properties;
                    $grouped[$areaName]['total_owners'] += (int)$item->total_owners;
                    $grouped[$areaName]['total_assigned'] += (int)$item->total_assigned;
                    $grouped[$areaName]['total_unassigned'] += (int)$item->total_unassigned;
                    $grouped[$areaName]['total_buildings'] += (int)$item->total_buildings;
                }
            }

            return collect(array_values($grouped));
        });

        $folders = $uploadedFolders->concat($areaFolders)->values();

        if (!empty($search)) {
            $s = mb_strtolower($search, 'UTF-8');
            $folders = $folders->filter(function ($f) use ($s) {
                return str_contains(mb_strtolower($f['area_name'], 'UTF-8'), $s);
            })->values();
        }

        $totalPropertiesOverall = (int)$folders->sum('total_properties');
        $totalOwnersOverall = (int)$folders->sum('total_owners');
        $totalAssignedOverall = (int)$folders->sum('total_assigned');
        $totalUnassignedOverall = (int)$folders->sum('total_unassigned');

        return response()->json([
            'success' => true,
            'total_folders' => $folders->count(),
            'total_properties' => $totalPropertiesOverall,
            'total_owners' => $totalOwnersOverall,
            'folders' => $folders,
            'stats' => [
                'total' => $totalPropertiesOverall,
                'assigned' => $totalAssignedOverall,
                'unassigned' => $totalUnassignedOverall,
                'areas_count' => $folders->count(),
                'deleted' => 0,
            ],
        ]);
    }

    /**
     * Find closest matching string from a catalog list using fuzzy / normalized scoring.
     */
    private function findBestMatch(string $value, array $catalogList): array
    {
        $val = trim(mb_strtolower($value, 'UTF-8'));
        if (empty($val) || empty($catalogList)) {
            return ['match' => null, 'confidence' => 0];
        }

        $bestMatch = null;
        $highestScore = 0;

        // Common real estate aliases / abbreviations to standard catalog representations
        $aliases = [
            'jvc' => 'jumeirah village circle',
            'jlt' => 'jumeirah lake towers',
            'jvt' => 'jumeirah village triangle',
            'downtown' => 'downtown dubai',
            'mbr' => 'mbr city',
            'mbrc' => 'mbr city',
            'bb' => 'business bay',
            'emaar' => 'emaar properties',
            'damac' => 'damac properties',
            'sobha' => 'sobha realty',
            'danube' => 'danube properties',
            'nakheel' => 'nakheel',
            'aldar' => 'aldar properties',
            'azizi' => 'azizi developments',
            'ellington' => 'ellington properties',
            'deyaar' => 'deyaar',
            'apt' => 'apartment',
            'appt' => 'apartment',
            'flat' => 'apartment',
            'th' => 'townhouse',
            'ph' => 'penthouse',
            'villa' => 'villa',
        ];

        // Noise words for developers/projects/communities/property types
        $noiseWords = ['properties', 'developments', 'development', 'developer', 'realty', 'real estate', 'group', 'holding', 'holdings', 'llc', 'tower', 'towers', 'residence', 'residences', 'dubai', 'the', 'project', 'estate', 'city'];
        $cleanVal = preg_replace('/\b(' . implode('|', $noiseWords) . ')\b/iu', '', $val);
        $cleanVal = trim(preg_replace('/\s+/u', ' ', $cleanVal));

        foreach ($catalogList as $catItem) {
            $cat = trim((string)$catItem);
            $catLower = mb_strtolower($cat, 'UTF-8');

            // 1. Exact match (case-insensitive)
            if ($catLower === $val) {
                return ['match' => $cat, 'confidence' => 100];
            }

            // 2. Alias resolution (e.g. 'Downtown' -> 'Downtown Dubai', 'JVC' -> 'Jumeirah Village Circle (JVC)')
            if (isset($aliases[$val])) {
                $targetAlias = $aliases[$val];
                if ($catLower === $targetAlias || str_contains($catLower, $targetAlias) || str_contains($targetAlias, $catLower)) {
                    return ['match' => $cat, 'confidence' => 98];
                }
            }

            // 3. Cleaned comparison (noise-words stripped)
            $cleanCat = preg_replace('/\b(' . implode('|', $noiseWords) . ')\b/iu', '', $catLower);
            $cleanCat = trim(preg_replace('/\s+/u', ' ', $cleanCat));

            if (!empty($cleanVal) && !empty($cleanCat) && $cleanVal === $cleanCat) {
                if ($highestScore < 95) {
                    $highestScore = 95;
                    $bestMatch = $cat;
                }
            }

            // 4. Word-boundary whole word match
            if (!empty($cleanVal) && mb_strlen($cleanVal) >= 3 && preg_match('/\b' . preg_quote($cleanVal, '/') . '\b/iu', $cleanCat)) {
                if ($highestScore < 90) {
                    $highestScore = 90;
                    $bestMatch = $cat;
                }
            }

            // 5. Substring match (with min length 4 to avoid false matches on short fragments)
            if (mb_strlen($val) >= 4 && mb_strlen($catLower) >= 4) {
                if (str_contains($catLower, $val) || str_contains($val, $catLower)) {
                    $subScore = 85;
                    if ($subScore > $highestScore) {
                        $highestScore = $subScore;
                        $bestMatch = $cat;
                    }
                }
            }

            // 6. similar_text percentage
            similar_text($val, $catLower, $percent);
            if ($percent > $highestScore) {
                $highestScore = (int)$percent;
                $bestMatch = $cat;
            }

            if (!empty($cleanVal) && !empty($cleanCat)) {
                similar_text($cleanVal, $cleanCat, $cleanPercent);
                if ($cleanPercent > $highestScore) {
                    $highestScore = (int)$cleanPercent;
                    $bestMatch = $cat;
                }
            }
        }

        if ($highestScore >= 60) {
            return ['match' => $bestMatch, 'confidence' => $highestScore];
        }

        return ['match' => null, 'confidence' => $highestScore];
    }

    /**
     * Normalize international phone numbers by extracting the last 9 digits.
     */
    private function normalizePhone($phone)
    {
        if (empty($phone)) return '';
        $digits = preg_replace('/[^0-9]/', '', (string)$phone);
        if (strlen($digits) >= 9) {
            return substr($digits, -9);
        }
        return $digits;
    }

    /**
     * Recursively clean UTF-8 strings to prevent JSON encoding errors.
     */
    private function cleanUtf8($data)
    {
        if (is_string($data)) {
            return mb_convert_encoding($data, 'UTF-8', 'UTF-8');
        }
        if (is_array($data)) {
            foreach ($data as $key => $val) {
                $data[$key] = $this->cleanUtf8($val);
            }
        }
        return $data;
    }

    /**
     * Display a listing of owner records with filtering, search, and KPI stats
     */
    public function index(Request $request)
    {
        $tab = $request->get('tab', 'all');

        if ($tab === 'deleted') {
            $query = OwnerRecord::onlyTrashed();
        } else {
            $query = OwnerRecord::query();
        }

        $query->withCount('activities')->with(['activities' => fn($q) => $q->latest()->limit(5)]);

        // Folder Filter
        if ($request->filled('folder_id')) {
            $query->where('folder_id', $request->folder_id);
        }

        // Agent Scoping & Filter
        $authUser = $request->user();
        $roleLower = strtolower($authUser->role ?? '');
        $isSuper = $authUser && (
            $authUser->is_super_user ||
            in_array($roleLower, ['superadmin', 'admin', 'manager', 'sales manager', 'sales_manager']) ||
            $authUser->hasPermission('owner_data.view_all') ||
            $authUser->hasPermission('*')
        );

        if (!$isSuper && $authUser) {
            $query->where(function ($q) use ($authUser) {
                $q->where('assigned_to', $authUser->name)
                  ->orWhereNull('assigned_to')
                  ->orWhere('assigned_to', '')
                  ->orWhere('assigned_to', 'Unassigned');
            });
        } elseif ($request->filled('assigned_to') && $request->assigned_to !== 'all') {
            if ($request->assigned_to === 'unassigned') {
                $query->where(fn($q) => $q->whereNull('assigned_to')->orWhere('assigned_to', '')->orWhere('assigned_to', 'Unassigned'));
            } else {
                $query->where('assigned_to', $request->assigned_to);
            }
        }

        // Search query
        if ($request->filled('search')) {
            $query->search($request->search);
        }

        // Area Filter (Supports Multi or Single + Smart Folder General / Unspecified Area)
        if ($request->has('area') && !empty($request->area) && $request->area !== 'all') {
            $areas = is_array($request->area) ? $request->area : explode(',', $request->area);
            $areas = array_filter(array_map('trim', $areas));
            if (!empty($areas)) {
                $hasUnspecified = in_array('General / Unspecified Area', $areas) || in_array('__unspecified__', $areas);
                $specifiedAreas = array_values(array_filter($areas, fn($a) => $a !== 'General / Unspecified Area' && $a !== '__unspecified__'));

                $query->where(function ($q) use ($hasUnspecified, $specifiedAreas) {
                    if (!empty($specifiedAreas)) {
                        $q->whereIn('area', $specifiedAreas);
                    }
                    if ($hasUnspecified) {
                        if (!empty($specifiedAreas)) {
                            $q->orWhereNull('area')->orWhere('area', '');
                        } else {
                            $q->whereNull('area')->orWhere('area', '');
                        }
                    }
                });
            }
        }

        // Property Type Filter (Supports Multi or Single)
        if ($request->has('property_type') && !empty($request->property_type) && $request->property_type !== 'all') {
            $types = is_array($request->property_type) ? $request->property_type : explode(',', $request->property_type);
            $types = array_filter(array_map('trim', $types));
            if (!empty($types)) {
                $query->whereIn('property_type', $types);
            }
        }

        // Bedrooms Filter (Supports Multi or Single)
        if ($request->has('bedrooms') && !empty($request->bedrooms) && $request->bedrooms !== 'all') {
            $beds = is_array($request->bedrooms) ? $request->bedrooms : explode(',', $request->bedrooms);
            $beds = array_filter(array_map('trim', $beds));
            if (!empty($beds)) {
                $query->whereIn('bedrooms', $beds);
            }
        }

        // Category Filter (Supports Multi or Single, e.g. 'Business Executives')
        if ($request->has('category') && !empty($request->category) && $request->category !== 'all') {
            $cats = is_array($request->category) ? $request->category : explode(',', $request->category);
            $cats = array_filter(array_map('trim', $cats));
            if (!empty($cats)) {
                $query->whereIn('category', $cats);
            }
        }

        // Date Range Filter on created_at
        if ($request->filled('date_from')) {
            $query->whereDate('created_at', '>=', $request->date_from);
        }
        if ($request->filled('date_to')) {
            $query->whereDate('created_at', '<=', $request->date_to);
        }

        // Tab: unassigned
        if ($tab === 'unassigned') {
            $query->where(function ($q) {
                $q->whereNull('assigned_to')->orWhere('assigned_to', '');
            });
        }

        // KPI Summary Statistics (Cached for fast page flipping)
        $kpiStats = Cache::remember('owner_data_kpi_stats', 60, function () {
            return [
                'totalAll' => OwnerRecord::count(),
                'totalAssigned' => OwnerRecord::whereNotNull('assigned_to')->where('assigned_to', '!=', '')->count(),
                'totalUnassigned' => OwnerRecord::where(function ($q) {
                    $q->whereNull('assigned_to')->orWhere('assigned_to', '');
                })->count(),
                'totalAreas' => OwnerRecord::distinct('area')->whereNotNull('area')->where('area', '!=', '')->count('area'),
                'totalDeleted' => OwnerRecord::onlyTrashed()->count(),
            ];
        });
        $totalAll = $kpiStats['totalAll'];
        $totalAssigned = $kpiStats['totalAssigned'];
        $totalUnassigned = $kpiStats['totalUnassigned'];
        $totalAreas = $kpiStats['totalAreas'];
        $totalDeleted = $kpiStats['totalDeleted'];

        // Distinct filter options (Cached for 5 minutes so paginated page queries are instantaneous)
        $filterOptions = Cache::remember('owner_data_filter_options', 300, function () {
            $defaultTypes = ['Apartment', 'Villa', 'Townhouse', 'Penthouse', 'Duplex', 'Commercial', 'Plot'];
            $defaultBedrooms = ['Studio', '1 Bedroom', '2 Bedrooms', '3 Bedrooms', '4 Bedrooms', '5+ Bedrooms'];

            $distinctAreas = OwnerRecord::select('area')
                ->whereNotNull('area')
                ->where('area', '!=', '')
                ->distinct()
                ->orderBy('area')
                ->pluck('area');

            $distinctPropertyTypes = OwnerRecord::select('property_type')
                ->whereNotNull('property_type')
                ->where('property_type', '!=', '')
                ->distinct()
                ->orderBy('property_type')
                ->pluck('property_type')
                ->merge($defaultTypes)
                ->unique()
                ->values();

            $distinctBedrooms = OwnerRecord::select('bedrooms')
                ->whereNotNull('bedrooms')
                ->where('bedrooms', '!=', '')
                ->whereNotIn('bedrooms', ['Apartment', 'Villa', 'Townhouse', 'Penthouse', 'Duplex', 'Plot'])
                ->distinct()
                ->orderBy('bedrooms')
                ->pluck('bedrooms')
                ->merge($defaultBedrooms)
                ->unique()
                ->values();

            $catList = OwnerCategory::where('is_active', true)->orderBy('sort_order')->orderBy('name')->pluck('name');
            $distinctCategories = OwnerRecord::select('category')
                ->whereNotNull('category')
                ->where('category', '!=', '')
                ->distinct()
                ->orderBy('category')
                ->pluck('category')
                ->merge($catList)
                ->push('Business Executives')
                ->unique()
                ->values();

            return [
                'areas' => $distinctAreas,
                'property_types' => $distinctPropertyTypes,
                'bedrooms' => $distinctBedrooms,
                'categories' => $distinctCategories,
            ];
        });

        $distinctAreas = $filterOptions['areas'];
        $distinctPropertyTypes = $filterOptions['property_types'];
        $distinctBedrooms = $filterOptions['bedrooms'];
        $distinctCategories = $filterOptions['categories'];

        // Sorting
        $allowedSorts = [
            'id', 'property_name', 'area', 'property_number', 'building_name',
            'bedrooms', 'property_type', 'category', 'owner_name', 'phone_number', 'mobile_number',
            'email', 'created_at', 'updated_at'
        ];
        $sortBy = in_array($request->get('sort_by'), $allowedSorts) ? $request->get('sort_by') : 'created_at';
        $sortOrder = strtolower($request->get('sort_order', 'desc')) === 'asc' ? 'asc' : 'desc';
        $query->orderBy($sortBy, $sortOrder);

        $perPage = (int) $request->get('per_page', 25);
        $records = $query->paginate($perPage);

        return response()->json([
            'success' => true,
            'data' => $records->items(),
            'current_page' => $records->currentPage(),
            'last_page' => $records->lastPage(),
            'per_page' => $records->perPage(),
            'total' => $records->total(),
            'stats' => [
                'total' => $totalAll,
                'assigned' => $totalAssigned,
                'unassigned' => $totalUnassigned,
                'areas_count' => $totalAreas,
                'deleted' => $totalDeleted,
            ],
            'filters' => [
                'areas' => $distinctAreas,
                'property_types' => $distinctPropertyTypes,
                'bedrooms' => $distinctBedrooms,
                'categories' => $distinctCategories,
            ],
        ]);
    }

    /**
     * Store a newly created owner record in storage.
     */
    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'owner_name'      => 'required|string|max:255',
            'property_name'   => 'nullable|string|max:255',
            'area'            => 'nullable|string|max:255',
            'property_number' => 'nullable|string|max:255',
            'building_name'   => 'nullable|string|max:255',
            'bedrooms'        => 'nullable|string|max:100',
            'property_type'   => 'nullable|string|max:100',
            'phone_number'    => 'nullable|string|max:50',
            'mobile_number'   => 'nullable|string|max:50',
            'email'           => 'nullable|email|max:255',
            'notes'           => 'nullable|string',
            'status'          => 'nullable|string|max:50',
            'category'        => 'nullable|string|max:255',
            'assigned_to'     => 'nullable|string|max:100',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'errors' => $validator->errors(),
            ], 422);
        }

        $data = $validator->validated();
        $rawAssignedTo = !empty($data['assigned_to']) ? trim((string)$data['assigned_to']) : '';
        $unassignedPlaceholders = ['unassigned', 'auto', 'none', '-', '--', 'n/a', 'na', 'not assigned', 'not_assigned', 'null', ''];
        $isPlaceholder = in_array(mb_strtolower($rawAssignedTo, 'UTF-8'), $unassignedPlaceholders, true);
        $isExplicitUnassigned = ($rawAssignedTo === 'Unassigned');

        $matchedActiveUser = null;
        if (!$isPlaceholder && !empty($rawAssignedTo)) {
            $matchedActiveUser = User::where('is_active', true)->get()->first(function ($u) use ($rawAssignedTo) {
                return strcasecmp($u->name, $rawAssignedTo) === 0 || strcasecmp($u->email, $rawAssignedTo) === 0;
            });
        }

        $data['assigned_to'] = $matchedActiveUser ? $matchedActiveUser->name : null;

        // Ensure category defaults to 'Business Executives' and is saved to owner_categories
        $category = !empty($data['category']) ? trim((string)$data['category']) : 'Business Executives';
        $data['category'] = $category;
        OwnerCategory::firstOrCreate(['name' => $category], ['is_active' => true, 'sort_order' => 0]);

        $record = OwnerRecord::create($data);

        // Auto-distribute if empty/rotation selected, unless explicitly set to 'Unassigned'
        if (empty($record->assigned_to) && !$isExplicitUnassigned) {
            LeadDistributionService::autoAssignOwnerRecord($record);
            $record->refresh();
        }

        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => 'Owner property record created successfully!',
            'record'  => $record,
        ], 201);
    }

    /**
     * Display the specified owner record.
     */
    public function show($id)
    {
        $record = OwnerRecord::withTrashed()->find($id);

        if (!$record) {
            return response()->json(['success' => false, 'message' => 'Record not found'], 404);
        }

        return response()->json([
            'success' => true,
            'record'  => $record,
        ]);
    }

    /**
     * Update the specified owner record in storage.
     */
    public function update(Request $request, $id)
    {
        $record = OwnerRecord::find($id);

        if (!$record) {
            return response()->json(['success' => false, 'message' => 'Record not found'], 404);
        }

        $validator = Validator::make($request->all(), [
            'owner_name'      => 'required|string|max:255',
            'property_name'   => 'nullable|string|max:255',
            'area'            => 'nullable|string|max:255',
            'property_number' => 'nullable|string|max:255',
            'building_name'   => 'nullable|string|max:255',
            'bedrooms'        => 'nullable|string|max:100',
            'property_type'   => 'nullable|string|max:100',
            'phone_number'    => 'nullable|string|max:50',
            'mobile_number'   => 'nullable|string|max:50',
            'email'           => 'nullable|email|max:255',
            'notes'           => 'nullable|string',
            'status'          => 'nullable|string|max:50',
            'category'        => 'nullable|string|max:255',
            'assigned_to'     => 'nullable|string|max:100',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'errors' => $validator->errors(),
            ], 422);
        }

        $data = $validator->validated();
        if (array_key_exists('assigned_to', $data) && $data['assigned_to'] === '') {
            $data['assigned_to'] = null;
        }

        if (array_key_exists('category', $data) && !empty($data['category'])) {
            $data['category'] = trim((string)$data['category']);
            OwnerCategory::firstOrCreate(['name' => $data['category']], ['is_active' => true, 'sort_order' => 0]);
        }

        $record->update($data);
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => 'Owner property record updated successfully!',
            'record'  => $record,
        ]);
    }

    /**
     * Remove the specified owner record from storage (soft delete).
     */
    public function destroy($id)
    {
        $record = OwnerRecord::find($id);

        if (!$record) {
            return response()->json(['success' => false, 'message' => 'Record not found'], 404);
        }

        $record->delete();
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => 'Owner record deleted successfully.',
        ]);
    }

    /**
     * Restore a soft-deleted owner record.
     */
    public function restore($id)
    {
        $record = OwnerRecord::onlyTrashed()->find($id);

        if (!$record) {
            return response()->json(['success' => false, 'message' => 'Record not found in recycle bin'], 404);
        }

        $record->restore();
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => 'Owner record restored successfully.',
            'record'  => $record,
        ]);
    }

    /**
     * Bulk delete selected owner records.
     */
    public function bulkDelete(Request $request)
    {
        $ids = $request->input('ids', []);

        if (empty($ids) || !is_array($ids)) {
            return response()->json(['success' => false, 'message' => 'No IDs provided'], 400);
        }

        $deletedCount = OwnerRecord::whereIn('id', $ids)->delete();
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => "{$deletedCount} owner record(s) deleted successfully.",
            'count'   => $deletedCount,
        ]);
    }

    /**
     * Bulk assign selected owner records to an advisor.
     */
    public function bulkAssign(Request $request)
    {
        $ids = $request->input('ids', []);
        $assignedTo = $request->input('assigned_to');

        if (empty($ids) || !is_array($ids)) {
            return response()->json(['success' => false, 'message' => 'No IDs provided'], 400);
        }

        if ($assignedTo === 'Unassigned') {
            $assignedTo = null;
        }

        $count = OwnerRecord::whereIn('id', $ids)->update(['assigned_to' => $assignedTo]);
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => "{$count} property record(s) assigned successfully.",
            'count'   => $count,
        ]);
    }

    /**
     * Evaluate whether an owner record row is a duplicate against database or previous file rows.
     * Respects multi-property owners: same phone across different projects/units is NOT a duplicate.
     */
    private function checkOwnerDuplicate(
        array $row,
        array $dbUnitBldgMap,
        array $dbPhoneRecords,
        array $dbEmailRecords,
        array &$fileUnitBldgMap,
        array &$filePhoneRecords,
        array &$fileEmailRecords,
        int $rowIndex
    ): array {
        $ownerName = trim((string)($row['owner_name'] ?? ($row['owner'] ?? ($row['client_name'] ?? ($row['name'] ?? ($row['Owner Name'] ?? ($row['Client Name'] ?? 'Unknown Owner')))))));
        if (empty($ownerName)) $ownerName = 'Unknown Owner';
        $mobilePhone = trim((string)($row['mobile_number'] ?? ''));
        $secPhone = trim((string)($row['phone_number'] ?? ''));
        $email = trim((string)($row['email'] ?? ''));
        $propNum = trim((string)($row['property_number'] ?? ''));
        $bldg = trim((string)($row['building_name'] ?? ($row['property_name'] ?? '')));

        $normP = $this->normalizePhone($mobilePhone);
        $normS = $this->normalizePhone($secPhone);
        $normEmail = (!empty($email) && str_contains($email, '@')) ? mb_strtolower(trim($email), 'UTF-8') : null;

        $inUnit = trim($propNum);
        $inBldg = trim($bldg);
        $inUnitNorm = mb_strtolower($inUnit, 'UTF-8');
        $inBldgNorm = mb_strtolower($inBldg, 'UTF-8');

        $isDuplicate = false;
        $duplicateSource = null;
        $matchedRecordId = null;
        $matchedInfo = null;

        // 1. Check against Database
        // 1A. Exact Unit + Building Match in Database
        if ($inUnitNorm !== '' && $inBldgNorm !== '') {
            $unitKey = $inUnitNorm . '::' . $inBldgNorm;
            if (isset($dbUnitBldgMap[$unitKey])) {
                $dbHit = $dbUnitBldgMap[$unitKey];
                $isDuplicate = true;
                $duplicateSource = 'database';
                $matchedRecordId = $dbHit['id'];
                $matchedInfo = "Already in Owner Data: {$dbHit['name']} (#{$dbHit['id']}) [Unit {$dbHit['unit']} in {$dbHit['building']}]";
            }
        }

        // 1B. Phone or Email Match against Database
        if (!$isDuplicate && (!empty($normP) || !empty($normS) || !empty($normEmail))) {
            $matchedDbRecords = [];
            if (!empty($normP) && isset($dbPhoneRecords[$normP])) {
                $matchedDbRecords = array_merge($matchedDbRecords, $dbPhoneRecords[$normP]);
            }
            if (!empty($normS) && isset($dbPhoneRecords[$normS])) {
                $matchedDbRecords = array_merge($matchedDbRecords, $dbPhoneRecords[$normS]);
            }
            if (!empty($normEmail) && isset($dbEmailRecords[$normEmail])) {
                $matchedDbRecords = array_merge($matchedDbRecords, $dbEmailRecords[$normEmail]);
            }

            foreach ($matchedDbRecords as $rec) {
                // If both have building names specified:
                if ($inBldgNorm !== '' && $rec['bldg_norm'] !== '') {
                    if ($inBldgNorm === $rec['bldg_norm']) {
                        // Same building! Check unit numbers
                        if ($inUnitNorm !== '' && $rec['unit_norm'] !== '' && $inUnitNorm !== $rec['unit_norm']) {
                            // Different unit in same building -> Valid distinct property
                            continue;
                        }
                        // Same unit or one/both units unspecified in same building -> Duplicate!
                        $isDuplicate = true;
                        $duplicateSource = 'database';
                        $matchedRecordId = $rec['id'];
                        $matchedInfo = "Already in Owner Data: {$rec['name']} (#{$rec['id']}) in {$rec['building']}";
                        break;
                    } else {
                        // Different buildings -> Distinct property for same owner! Not a duplicate.
                        continue;
                    }
                } elseif ($inBldgNorm === '' && $rec['bldg_norm'] === '') {
                    // Neither has building specified, but phone or email matches -> Duplicate contact
                    $isDuplicate = true;
                    $duplicateSource = 'database';
                    $matchedRecordId = $rec['id'];
                    $matchedInfo = "Already in Owner Data: {$rec['name']} (#{$rec['id']}) [Phone/Email]";
                    break;
                }
            }
        }

        // 2. Check against previous rows within the same File
        if (!$isDuplicate) {
            // 2A. Exact Unit + Building Match in File
            if ($inUnitNorm !== '' && $inBldgNorm !== '') {
                $unitKey = $inUnitNorm . '::' . $inBldgNorm;
                if (isset($fileUnitBldgMap[$unitKey])) {
                    $fHit = $fileUnitBldgMap[$unitKey];
                    $isDuplicate = true;
                    $duplicateSource = 'file';
                    $matchedInfo = "Duplicate in File: Row #{$fHit['row']} ({$fHit['name']}) [Same Unit in {$inBldg}]";
                }
            }

            // 2B. Phone or Email Match within File
            if (!$isDuplicate && (!empty($normP) || !empty($normS) || !empty($normEmail))) {
                $matchedFileRecords = [];
                if (!empty($normP) && isset($filePhoneRecords[$normP])) {
                    $matchedFileRecords = array_merge($matchedFileRecords, $filePhoneRecords[$normP]);
                }
                if (!empty($normS) && isset($filePhoneRecords[$normS])) {
                    $matchedFileRecords = array_merge($matchedFileRecords, $filePhoneRecords[$normS]);
                }
                if (!empty($normEmail) && isset($fileEmailRecords[$normEmail])) {
                    $matchedFileRecords = array_merge($matchedFileRecords, $fileEmailRecords[$normEmail]);
                }

                foreach ($matchedFileRecords as $fRec) {
                    if ($inBldgNorm !== '' && $fRec['bldg_norm'] !== '') {
                        if ($inBldgNorm === $fRec['bldg_norm']) {
                            if ($inUnitNorm !== '' && $fRec['unit_norm'] !== '' && $inUnitNorm !== $fRec['unit_norm']) {
                                continue;
                            }
                            $isDuplicate = true;
                            $duplicateSource = 'file';
                            $matchedInfo = "Duplicate in File: Row #{$fRec['row']} ({$fRec['name']}) in {$inBldg}";
                            break;
                        } else {
                            // Different building -> Not duplicate in file!
                            continue;
                        }
                    } elseif ($inBldgNorm === '' && $fRec['bldg_norm'] === '') {
                        $isDuplicate = true;
                        $duplicateSource = 'file';
                        $matchedInfo = "Duplicate in File: Row #{$fRec['row']} ({$fRec['name']}) [Same Phone/Email]";
                        break;
                    }
                }
            }
        }

        // If not a duplicate, record into file tracking maps for subsequent rows in the file
        if (!$isDuplicate) {
            $fileRec = [
                'row' => $rowIndex,
                'name' => $ownerName,
                'unit' => $inUnit,
                'building' => $inBldg,
                'unit_norm' => $inUnitNorm,
                'bldg_norm' => $inBldgNorm,
            ];
            if ($inUnitNorm !== '' && $inBldgNorm !== '') {
                $fileUnitBldgMap[$inUnitNorm . '::' . $inBldgNorm] = $fileRec;
            }
            if (!empty($normP)) $filePhoneRecords[$normP][] = $fileRec;
            if (!empty($normS)) $filePhoneRecords[$normS][] = $fileRec;
            if (!empty($normEmail)) $fileEmailRecords[$normEmail][] = $fileRec;
        }

        return [
            'is_duplicate' => $isDuplicate,
            'duplicate_source' => $duplicateSource,
            'matched_record_id' => $matchedRecordId,
            'matched_info' => $matchedInfo,
        ];
    }

    /**
     * Preview and analyze CSV / Excel owner records against database duplicates before saving.
     */
    public function preview(Request $request)
    {
        $rawRows = $request->input('records', []);
        $rows = $this->cleanUtf8($rawRows);

        if (empty($rows) || !is_array($rows)) {
            return response()->json(['success' => false, 'message' => 'No import rows provided'], 400);
        }

        // 1. Preload existing database Owner Records for cross-matching duplicates
        $existingOwnerRecords = OwnerRecord::withoutTrashed()
            ->select('id', 'owner_name', 'phone_number', 'mobile_number', 'email', 'property_number', 'building_name', 'property_name')
            ->get();

        $dbUnitBldgMap = [];
        $dbPhoneRecords = [];
        $dbEmailRecords = [];

        foreach ($existingOwnerRecords as $r) {
            $normP = $this->normalizePhone($r->mobile_number);
            $normS = $this->normalizePhone($r->phone_number);
            $normEmail = (!empty($r->email) && str_contains($r->email, '@')) ? mb_strtolower(trim($r->email), 'UTF-8') : null;

            $unit = trim((string)$r->property_number);
            $bldg = trim((string)($r->building_name ?: $r->property_name));
            $unitNorm = mb_strtolower($unit, 'UTF-8');
            $bldgNorm = mb_strtolower($bldg, 'UTF-8');

            $recData = [
                'id' => $r->id,
                'name' => $r->owner_name,
                'unit' => $unit,
                'building' => $bldg,
                'unit_norm' => $unitNorm,
                'bldg_norm' => $bldgNorm,
            ];

            if ($unitNorm !== '' && $bldgNorm !== '') {
                $unitKey = $unitNorm . '::' . $bldgNorm;
                if (!isset($dbUnitBldgMap[$unitKey])) {
                    $dbUnitBldgMap[$unitKey] = $recData;
                }
            }

            if (!empty($normP)) $dbPhoneRecords[$normP][] = $recData;
            if (!empty($normS)) $dbPhoneRecords[$normS][] = $recData;
            if (!empty($normEmail)) $dbEmailRecords[$normEmail][] = $recData;
        }

        // 2. In-file duplicate trackers & counters
        $fileUnitBldgMap = [];
        $filePhoneRecords = [];
        $fileEmailRecords = [];

        $duplicateCount = 0;
        $dbDuplicateCount = 0;
        $fileDuplicateCount = 0;
        $newCount = 0;
        $duplicatesList = [];

        foreach ($rows as $index => $row) {
            $ownerName = trim((string)($row['owner_name'] ?? ($row['owner'] ?? ($row['client_name'] ?? ($row['name'] ?? ($row['Owner Name'] ?? ($row['Client Name'] ?? 'Unknown Owner')))))));
            if (empty($ownerName)) $ownerName = 'Unknown Owner';
            $mobilePhone = trim((string)($row['mobile_number'] ?? ''));
            $secPhone = trim((string)($row['phone_number'] ?? ''));
            $email = trim((string)($row['email'] ?? ''));
            $propNum = trim((string)($row['property_number'] ?? ''));
            $bldg = trim((string)($row['building_name'] ?? ''));
            $propName = trim((string)($row['property_name'] ?? ''));
            $area = trim((string)($row['area'] ?? ''));

            $dupCheck = $this->checkOwnerDuplicate(
                $row,
                $dbUnitBldgMap,
                $dbPhoneRecords,
                $dbEmailRecords,
                $fileUnitBldgMap,
                $filePhoneRecords,
                $fileEmailRecords,
                $index + 1
            );

            if ($dupCheck['is_duplicate']) {
                $duplicateCount++;
                if ($dupCheck['duplicate_source'] === 'database') {
                    $dbDuplicateCount++;
                } else {
                    $fileDuplicateCount++;
                }
                $duplicatesList[] = [
                    'row_index' => $index + 1,
                    'owner_name' => $ownerName,
                    'phone' => $mobilePhone ?: $secPhone,
                    'email' => $email,
                    'property_number' => $propNum,
                    'building_name' => $bldg ?: $propName,
                    'area' => $area,
                    'is_duplicate' => true,
                    'duplicate_source' => $dupCheck['duplicate_source'],
                    'matched_with' => $dupCheck['matched_info'],
                    'matched_record_id' => $dupCheck['matched_record_id'],
                ];
            } else {
                $newCount++;
            }
        }

        return response()->json($this->cleanUtf8([
            'success' => true,
            'total_records' => count($rows),
            'new_count' => $newCount,
            'duplicate_count' => $duplicateCount,
            'db_duplicate_count' => $dbDuplicateCount,
            'file_duplicate_count' => $fileDuplicateCount,
            'duplicates' => $duplicatesList,
            'has_unmatched' => false,
            'unmatched' => ['community' => [], 'project' => [], 'property_type' => []],
        ]));
    }

    /**
     * Bulk import owner records from CSV / array payload with duplicate resolution.
     */
    public function import(Request $request)
    {
        $rawRows = $request->input('records', []);
        $rows = $this->cleanUtf8($rawRows);
        $valueMappings = $request->input('value_mappings', []);
        $newCatalogItems = $request->input('new_catalog_items', []);
        $duplicateMode = $request->input('duplicate_mode', 'skip'); // 'skip' or 'update'
        $importCategory = trim((string)$request->input('category', 'Business Executives'));
        if (empty($importCategory)) {
            $importCategory = 'Business Executives';
        }
        OwnerCategory::firstOrCreate(['name' => $importCategory], ['is_active' => true, 'sort_order' => 0]);

        if (empty($rows) || !is_array($rows)) {
            return response()->json(['success' => false, 'message' => 'No import rows provided'], 400);
        }

        $folderName = trim((string)($request->input('folder_name') ?: $request->input('file_name') ?: ('Upload ' . now()->format('Y-m-d H:i'))));
        $folderFileName = trim((string)($request->input('file_name') ?: $folderName));
        $folderAssignedTo = trim((string)$request->input('assigned_to', '')) ?: null;

        // Clean up any stale 0-record folders with this name (e.g. from aborted/deleted imports)
        OwnerFolder::withTrashed()
            ->whereRaw('LOWER(name) = ?', [mb_strtolower($folderName, 'UTF-8')])
            ->whereDoesntHave('records')
            ->forceDelete();

        $folderExists = OwnerFolder::whereRaw('LOWER(name) = ?', [mb_strtolower($folderName, 'UTF-8')])
            ->has('records')
            ->exists();
        if ($folderExists) {
            return response()->json([
                'success' => false,
                'message' => "Folder '{$folderName}' already exists! Please change the Folder Name before importing.",
            ], 422);
        }

        $folder = OwnerFolder::create([
            'name' => $folderName,
            'file_name' => $folderFileName,
            'assigned_to' => $folderAssignedTo,
            'created_by' => $request->user()?->name ?: 'Admin',
            'total_records' => 0,
        ]);

        $imported = 0;
        $skipped = 0;
        $updated = 0;

        // Preload database contacts for duplicate detection
        $existingOwnerRecords = OwnerRecord::withoutTrashed()
            ->select('id', 'owner_name', 'phone_number', 'mobile_number', 'email', 'property_number', 'building_name', 'property_name')
            ->get();

        $dbUnitBldgMap = [];
        $dbPhoneRecords = [];
        $dbEmailRecords = [];

        foreach ($existingOwnerRecords as $r) {
            $normP = $this->normalizePhone($r->mobile_number);
            $normS = $this->normalizePhone($r->phone_number);
            $normEmail = (!empty($r->email) && str_contains($r->email, '@')) ? mb_strtolower(trim($r->email), 'UTF-8') : null;

            $unit = trim((string)$r->property_number);
            $bldg = trim((string)($r->building_name ?: $r->property_name));
            $unitNorm = mb_strtolower($unit, 'UTF-8');
            $bldgNorm = mb_strtolower($bldg, 'UTF-8');

            $recData = [
                'id' => $r->id,
                'name' => $r->owner_name,
                'unit' => $unit,
                'building' => $bldg,
                'unit_norm' => $unitNorm,
                'bldg_norm' => $bldgNorm,
            ];

            if ($unitNorm !== '' && $bldgNorm !== '') {
                $unitKey = $unitNorm . '::' . $bldgNorm;
                if (!isset($dbUnitBldgMap[$unitKey])) {
                    $dbUnitBldgMap[$unitKey] = $recData;
                }
            }

            if (!empty($normP)) $dbPhoneRecords[$normP][] = $recData;
            if (!empty($normS)) $dbPhoneRecords[$normS][] = $recData;
            if (!empty($normEmail)) $dbEmailRecords[$normEmail][] = $recData;
        }

        $fileUnitBldgMap = [];
        $filePhoneRecords = [];
        $fileEmailRecords = [];

        DB::beginTransaction();
        try {
            // Optional: register any new catalog items if provided
            if (!empty($newCatalogItems) && is_array($newCatalogItems)) {
                foreach ($newCatalogItems as $newItem) {
                    $cat = $newItem['category'] ?? '';
                    $name = trim((string)($newItem['name'] ?? ''));
                    if (empty($name)) continue;

                    if ($cat === 'community') {
                        Community::firstOrCreate(
                            ['name' => mb_substr($name, 0, 255, 'UTF-8')],
                            ['city' => 'Dubai', 'is_active' => true, 'sort_order' => 99]
                        );
                    } elseif ($cat === 'project') {
                        Project::firstOrCreate(
                            ['name' => mb_substr($name, 0, 255, 'UTF-8')],
                            ['is_active' => true, 'sort_order' => 99]
                        );
                    } elseif ($cat === 'property_type') {
                        PropertyType::firstOrCreate(
                            ['name' => mb_substr($name, 0, 255, 'UTF-8')],
                            ['is_active' => true, 'sort_order' => 99]
                        );
                    }
                }
            }

            $fallbackComms = Community::where('is_active', true)->pluck('name')->toArray();
            $fallbackProjs = Project::where('is_active', true)->pluck('name')->toArray();
            $fallbackProps = PropertyType::where('is_active', true)->pluck('name')->toArray();
            $activeUsers = User::where('is_active', true)->get();

            foreach ($rows as $index => $row) {
                $ownerName = trim((string)($row['owner_name'] ?? ($row['owner'] ?? ($row['client_name'] ?? ($row['name'] ?? ($row['Owner Name'] ?? ($row['Client Name'] ?? '')))))));
                if (empty($ownerName)) {
                    $ownerName = 'Unknown Owner';
                }

                $mobilePhone = trim((string)($row['mobile_number'] ?? ''));
                $secPhone = trim((string)($row['phone_number'] ?? ''));
                $email = trim((string)($row['email'] ?? ''));
                $propNum = trim((string)($row['property_number'] ?? ''));
                $building = trim((string)($row['building_name'] ?? ''));
                $propName = trim((string)($row['property_name'] ?? ''));
                $rawBedrooms = $row['bedrooms'] ?? null;
                $rawPropType = $row['property_type'] ?? null;

                // Smart detection: if bedrooms contains a property type word and property_type is empty, reassign
                $propertyTypeKeywords = ['apartment', 'villa', 'townhouse', 'penthouse', 'duplex', 'commercial', 'office', 'plot', 'mansion'];
                if (!empty($rawBedrooms) && empty($rawPropType)) {
                    foreach ($propertyTypeKeywords as $kw) {
                        if (stripos($rawBedrooms, $kw) !== false) {
                            $rawPropType = $rawBedrooms;
                            $rawBedrooms = null;
                            break;
                        }
                    }
                }

                // Check Duplicate Status using real-estate aware logic
                $dupCheck = $this->checkOwnerDuplicate(
                    $row,
                    $dbUnitBldgMap,
                    $dbPhoneRecords,
                    $dbEmailRecords,
                    $fileUnitBldgMap,
                    $filePhoneRecords,
                    $fileEmailRecords,
                    $index + 1
                );

                $rowCategory = !empty($row['category']) ? trim((string)$row['category']) : $importCategory;

                // Handle Duplicate Resolution
                if ($dupCheck['is_duplicate']) {
                    if ($duplicateMode === 'skip') {
                        $skipped++;
                        continue;
                    } elseif ($duplicateMode === 'update') {
                        if ($dupCheck['matched_record_id']) {
                            $existing = OwnerRecord::find($dupCheck['matched_record_id']);
                            if ($existing) {
                                $updateData = [];
                                if (!empty($mobilePhone)) $updateData['mobile_number'] = $mobilePhone;
                                if (!empty($secPhone)) $updateData['phone_number'] = $secPhone;
                                if (!empty($email)) $updateData['email'] = $email;
                                if (!empty($row['notes'])) $updateData['notes'] = $row['notes'];
                                if (!empty($rawBedrooms)) $updateData['bedrooms'] = $rawBedrooms;
                                if (!empty($rawPropType)) $updateData['property_type'] = $rawPropType;
                                if (!empty($rowCategory)) $updateData['category'] = $rowCategory;

                                if (!empty($updateData)) {
                                    $existing->update($updateData);
                                }
                                $updated++;
                                continue;
                            }
                        }
                        // If file-only duplicate, skip to prevent creating duplicate records
                        $skipped++;
                        continue;
                    }
                }

                // Standardize casing if exact case-insensitive match exists in catalog, otherwise preserve raw string as-is
                $area = !empty($row['area']) ? trim((string)$row['area']) : null;
                if (!empty($area)) {
                    if (isset($valueMappings['community'][$area])) {
                        $area = $valueMappings['community'][$area];
                    } else {
                        foreach ($fallbackComms as $c) {
                            if (strcasecmp($c, $area) === 0) {
                                $area = $c;
                                break;
                            }
                        }
                    }
                }

                if (!empty($building)) {
                    if (isset($valueMappings['project'][$building])) {
                        $building = $valueMappings['project'][$building];
                    } else {
                        foreach ($fallbackProjs as $p) {
                            if (strcasecmp($p, $building) === 0) {
                                $building = $p;
                                break;
                            }
                        }
                    }
                }

                if (!empty($propName)) {
                    if (isset($valueMappings['project'][$propName])) {
                        $propName = $valueMappings['project'][$propName];
                    } else {
                        foreach ($fallbackProjs as $p) {
                            if (strcasecmp($p, $propName) === 0) {
                                $propName = $p;
                                break;
                            }
                        }
                    }
                }

                if (!empty($rawPropType)) {
                    if (isset($valueMappings['property_type'][$rawPropType])) {
                        $rawPropType = $valueMappings['property_type'][$rawPropType];
                    } else {
                        foreach ($fallbackProps as $pt) {
                            if (strcasecmp($pt, $rawPropType) === 0) {
                                $rawPropType = $pt;
                                break;
                            }
                        }
                    }
                }

                // Assign to active advisor only if explicitly specified in the row, otherwise leave UNASSIGNED
                $rawAssignedTo = !empty($row['assigned_to']) ? trim((string)$row['assigned_to']) : '';
                $unassignedPlaceholders = ['unassigned', 'auto', 'none', '-', '--', 'n/a', 'na', 'not assigned', 'not_assigned', 'null', ''];
                $isPlaceholder = in_array(mb_strtolower($rawAssignedTo, 'UTF-8'), $unassignedPlaceholders, true);

                $matchedActiveUser = null;
                if (!$isPlaceholder && !empty($rawAssignedTo)) {
                    $matchedActiveUser = $activeUsers->first(function ($u) use ($rawAssignedTo) {
                        return strcasecmp($u->name, $rawAssignedTo) === 0 || strcasecmp($u->email, $rawAssignedTo) === 0;
                    });
                }

                $assignedTo = $matchedActiveUser ? $matchedActiveUser->name : $folderAssignedTo;

                // Create the Owner Record linked to the uploaded folder
                OwnerRecord::create([
                    'folder_id'       => $folder->id,
                    'property_name'   => $propName,
                    'area'            => $area,
                    'property_number' => $propNum ?: null,
                    'building_name'   => $building,
                    'bedrooms'        => $rawBedrooms,
                    'property_type'   => $rawPropType,
                    'owner_name'      => $ownerName,
                    'phone_number'    => $secPhone ?: null,
                    'mobile_number'   => $mobilePhone ?: null,
                    'email'           => $email ?: null,
                    'notes'           => $row['notes'] ?? null,
                    'status'          => $row['status'] ?? 'active',
                    'category'        => $rowCategory,
                    'assigned_to'     => $assignedTo,
                ]);

                $imported++;
            }
            $folder->update(['total_records' => $imported]);
            DB::commit();
            static::clearOwnerCache();

            return response()->json($this->cleanUtf8([
                'success'  => true,
                'message'  => "Successfully imported {$imported} owner records into folder '{$folder->name}'!",
                'imported' => $imported,
                'skipped'  => $skipped,
                'updated'  => $updated,
                'folder'   => $folder,
            ]));
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json(['success' => false, 'message' => 'Import failed: ' . $e->getMessage()], 500);
        }
    }

    /**
     * Claim an unassigned owner property record to the authenticated user.
     */
    public function claim(Request $request, $id)
    {
        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthenticated.'], 401);
        }

        $canClaim = $authUser->hasPermission('*') || 
                    $authUser->hasPermission('owner_data.claim') || 
                    $authUser->hasPermission('owner_data.assign') ||
                    $authUser->hasPermission('lead_pool.claim') || 
                    $authUser->hasPermission('lead_pool.assign');

        if (!$canClaim) {
            return response()->json([
                'error' => 'Unauthorized: You do not have permission to claim records from Owner Data.'
            ], 403);
        }

        $record = OwnerRecord::findOrFail($id);

        if (!empty($record->assigned_to) && $record->assigned_to !== 'Unassigned') {
            return response()->json([
                'error' => "This owner property record is already assigned to {$record->assigned_to} and cannot be claimed."
            ], 422);
        }

        $agentName = $authUser->name;
        $record->update([
            'assigned_to' => $agentName,
        ]);
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => "Owner property record successfully claimed by {$agentName}!",
            'record'  => $record->fresh(),
        ]);
    }

    /**
     * Bulk claim multiple unassigned owner records.
     */
    public function bulkClaim(Request $request)
    {
        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthenticated.'], 401);
        }

        $canClaim = $authUser->hasPermission('*') || 
                    $authUser->hasPermission('owner_data.claim') || 
                    $authUser->hasPermission('owner_data.assign') ||
                    $authUser->hasPermission('lead_pool.claim') || 
                    $authUser->hasPermission('lead_pool.assign');

        if (!$canClaim) {
            return response()->json([
                'error' => 'Unauthorized: You do not have permission to claim records from Owner Data.'
            ], 403);
        }

        $request->validate([
            'ids' => 'required|array',
            'ids.*' => 'integer',
        ]);

        $ids = $request->input('ids', []);
        if (empty($ids)) {
            return response()->json(['error' => 'No records selected.'], 422);
        }

        $unassignedRecords = OwnerRecord::whereIn('id', $ids)
            ->where(function($q) {
                $q->whereNull('assigned_to')
                  ->orWhere('assigned_to', '')
                  ->orWhere('assigned_to', 'Unassigned');
            })
            ->get();

        if ($unassignedRecords->isEmpty()) {
            return response()->json([
                'error' => 'None of the selected records can be claimed because they are already assigned to an advisor.'
            ], 422);
        }

        $agentName = $authUser->name;
        $claimedCount = 0;
        foreach ($unassignedRecords as $record) {
            $record->update(['assigned_to' => $agentName]);
            $claimedCount++;
        }
        static::clearOwnerCache();

        $skippedCount = count($ids) - $claimedCount;
        $msg = "{$claimedCount} owner record(s) successfully claimed by {$agentName}!";
        if ($skippedCount > 0) {
            $msg .= " ({$skippedCount} already assigned record(s) skipped).";
        }

        return response()->json([
            'success' => true,
            'message' => $msg,
            'claimed_count' => $claimedCount,
            'skipped_count' => $skippedCount,
        ]);
    }

    /**
     * Get all logged activities / comments for an owner record.
     */
    public function getActivities($id)
    {
        $record = OwnerRecord::withTrashed()->findOrFail($id);
        $activities = OwnerActivity::where('owner_record_id', $record->id)
            ->latest()
            ->get();

        return response()->json([
            'success' => true,
            'activities' => $activities,
        ]);
    }

    /**
     * Log a call outcome, note, or status change on an owner record.
     */
    public function logActivity(Request $request, $id)
    {
        $authUser = $request->user();
        $record = OwnerRecord::findOrFail($id);

        $validated = $request->validate([
            'type' => 'nullable|string|max:50',
            'call_outcome' => 'nullable|string|max:100',
            'status' => 'nullable|string|max:50',
            'description' => 'nullable|string|max:2000',
        ]);

        $type = $validated['type'] ?? 'call';
        $outcome = $validated['call_outcome'] ?? null;
        $desc = trim((string)($validated['description'] ?? ''));

        if (empty($desc) && empty($outcome)) {
            return response()->json(['error' => 'Please enter a comment or select an activity outcome.'], 422);
        }

        $userName = $authUser ? $authUser->name : 'Agent';

        $activity = OwnerActivity::create([
            'owner_record_id' => $record->id,
            'user_name' => $userName,
            'type' => $type,
            'call_outcome' => $outcome,
            'description' => $desc ?: ($outcome ? "Call outcome logged: {$outcome}" : 'Activity logged'),
        ]);

        if (!empty($validated['status'])) {
            $record->status = $validated['status'];
        }

        if (!empty($outcome)) {
            $record->call_outcome = $outcome;
            $lower = strtolower($outcome);
            if (in_array($lower, ['unanswered', 'no answer', 'wrong number', 'dnc', 'not interested'])) {
                $record->status = $lower === 'dnc' ? 'dnc' : ($lower === 'wrong number' ? 'invalid' : 'unanswered');
            } elseif (in_array($lower, ['qualified', 'converted'])) {
                $record->status = 'converted';
            } elseif (in_array($lower, ['answered', 'interested', 'callback', 'follow-up'])) {
                $record->status = 'active';
            }
        }

        if (empty($record->assigned_to) || $record->assigned_to === 'Unassigned') {
            $record->assigned_to = $userName;
        }

        $record->save();
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => 'Activity logged successfully.',
            'activity' => $activity,
            'record' => $record->fresh(['activities'])->loadCount('activities'),
        ]);
    }

    /**
     * Convert an OwnerRecord into a CRM Contact & Seller/Landlord Opportunity (+ Lead button).
     * For Tele Sales agents (or qualify_only=true), creates/links the Contact WITHOUT creating an Opportunity,
     * staging it for Qualification & Sales Manager/Agent assignment.
     */
    public function convertToLead(Request $request, $id)
    {
        $authUser = $request->user();
        $record = OwnerRecord::findOrFail($id);
        $userName = $authUser ? $authUser->name : 'Agent';

        $roleLower = strtolower($authUser->role ?? '');
        $deptLower = strtolower($authUser->department ?? '');
        $isTelesales = str_contains($roleLower, 'tele') || str_contains($deptLower, 'tele');
        $qualifyOnly = $isTelesales || $request->boolean('qualify_only', false) || $request->input('create_opportunity') === false;

        $phone = $record->mobile_number ?: $record->phone_number;
        $contact = null;

        if (!empty($phone)) {
            $norm = $this->normalizePhone($phone);
            if (strlen($norm) >= 7) {
                $contact = Contact::where('phone', 'like', "%{$norm}")
                    ->orWhere('secondary_phone', 'like', "%{$norm}")
                    ->first();
            }
        }

        if (!$contact) {
            $words = preg_split('/\s+/', trim($record->owner_name ?: 'Owner'));
            $initials = strtoupper(substr($words[0] ?? 'O', 0, 1) . substr($words[1] ?? '', 0, 1));
            $contact = Contact::create([
                'name' => $record->owner_name ?: 'Property Owner',
                'initials' => $initials ?: 'PO',
                'phone' => $phone ?: ('+971-' . rand(500000000, 599999999)),
                'secondary_phone' => $record->phone_number && $record->phone_number !== $phone ? $record->phone_number : null,
                'email' => $record->email ?: null,
                'nationality' => null,
                'source' => 'Owner Data',
                'lead_type' => 'Hot',
                'assigned_to' => $record->assigned_to ?: $userName,
                'assigned_at' => now(),
                'state' => 'assigned',
                'next_action' => "Follow up with Owner ({$record->building_name} {$record->property_number})",
                'next_action_due_at' => now()->addHours(24),
                'sla_status' => 'on_track',
            ]);
        }

        if ($qualifyOnly) {
            // Tele Sales flow: Do NOT create an Opportunity or mark OwnerRecord converted/logged yet!
            // Wait until QualifyLeadModal is actually submitted.
            $contactArray = $contact->toArray();
            $contactArray['owner_specs'] = [
                'lead_type' => 'seller_landlord',
                'sub_type' => 'seller',
                'property_type' => $record->property_type ?: '',
                'community' => $record->area ?: '',
                'project' => $record->building_name ?: '',
                'bedrooms' => $record->bedrooms ?: '',
                'notes' => trim("{$record->building_name} {$record->property_number} ({$record->area})"),
            ];

            return response()->json([
                'success' => true,
                'qualify_only' => true,
                'message' => "Owner '{$record->owner_name}' ready for Qualification & Sales Manager/Agent assignment.",
                'contact' => $contactArray,
                'opportunity' => null,
            ]);
        }

        $opp = Opportunity::create([
            'contact_id' => $contact->id,
            'opportunity_type' => 'seller',
            'stage' => 'qualified',
            'temperature' => 'hot',
            'current_owner_name' => $record->assigned_to ?: $userName,
            'originating_agent_name' => $userName,
            'next_action' => "Owner Listing Consultation — {$record->building_name}",
            'next_action_due_at' => now()->addHours(24),
            'sla_status' => 'on_track',
            'is_orphaned' => false,
            'key_requirement' => trim("{$record->property_type} | {$record->bedrooms} | {$record->area} | {$record->building_name} Unit {$record->property_number}"),
        ]);

        Activity::create([
            'contact_id' => $contact->id,
            'opportunity_id' => $opp->id,
            'user_name' => $userName,
            'type' => 'qualification',
            'description' => "🏆 Converted from Owner Data (#{$record->id}) by {$userName}.",
        ]);

        OwnerActivity::create([
            'owner_record_id' => $record->id,
            'user_name' => $userName,
            'type' => 'conversion',
            'call_outcome' => 'Converted',
            'description' => "🏆 Converted to CRM Lead & Opportunity #{$opp->id} by {$userName}.",
        ]);

        $record->status = 'converted';
        $record->call_outcome = 'Converted';
        if (empty($record->assigned_to) || $record->assigned_to === 'Unassigned') {
            $record->assigned_to = $userName;
        }
        $record->save();
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'qualify_only' => false,
            'message' => "Owner '{$record->owner_name}' converted to Lead & Opportunity #{$opp->id}!",
            'contact' => $contact,
            'opportunity' => $opp,
            'record' => $record->fresh(['activities'])->loadCount('activities'),
        ]);
    }

    /**
     * Delete an uploaded OwnerFolder and all its OwnerRecord rows.
     */
    public function deleteFolder(Request $request, $id)
    {
        $folder = OwnerFolder::findOrFail($id);
        $folderName = $folder->name;

        $deletedRecords = OwnerRecord::where('folder_id', $folder->id)->delete();
        $folder->delete();
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => "Folder '{$folderName}' and {$deletedRecords} record(s) deleted.",
            'deleted_records' => $deletedRecords,
        ]);
    }

    /**
     * Delete all un-foldered OwnerRecord rows belonging to a specific legacy Area card.
     */
    public function deleteFolderByArea(Request $request)
    {
        $areaName = trim((string)$request->input('area_name', ''));
        if (empty($areaName)) {
            return response()->json(['success' => false, 'message' => 'Area name is required.'], 422);
        }

        $query = OwnerRecord::whereNull('folder_id');
        if ($areaName === 'General / Unspecified Area') {
            $query->where(fn($q) => $q->whereNull('area')->orWhere('area', ''));
        } else {
            $query->where('area', $areaName);
        }

        $deletedRecords = $query->delete();
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => "Folder '{$areaName}' and {$deletedRecords} record(s) deleted.",
            'deleted_records' => $deletedRecords,
        ]);
    }

    /**
     * Assign an entire uploaded OwnerFolder (and all its records) to an Agent.
     */
    public function assignFolder(Request $request, $id)
    {
        $folder = OwnerFolder::findOrFail($id);
        $assignedTo = trim((string)$request->input('assigned_to', ''));
        $finalAssignee = ($assignedTo === '' || strtolower($assignedTo) === 'unassigned') ? null : $assignedTo;

        $folder->assigned_to = $finalAssignee;
        $folder->save();

        $updatedCount = OwnerRecord::where('folder_id', $folder->id)->update(['assigned_to' => $finalAssignee]);
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => $finalAssignee
                ? "Folder '{$folder->name}' ({$updatedCount} records) assigned to {$finalAssignee}!"
                : "Folder '{$folder->name}' ({$updatedCount} records) returned to Unassigned Pool.",
            'folder' => $folder,
            'updated_count' => $updatedCount,
        ]);
    }

    /**
     * Assign all un-foldered OwnerRecord rows in a legacy Area card to an Agent.
     */
    public function assignFolderByArea(Request $request)
    {
        $areaName = trim((string)$request->input('area_name', ''));
        if (empty($areaName)) {
            return response()->json(['success' => false, 'message' => 'Area name is required.'], 422);
        }

        $assignedTo = trim((string)$request->input('assigned_to', ''));
        $finalAssignee = ($assignedTo === '' || strtolower($assignedTo) === 'unassigned') ? null : $assignedTo;

        $query = OwnerRecord::whereNull('folder_id');
        if ($areaName === 'General / Unspecified Area') {
            $query->where(fn($q) => $q->whereNull('area')->orWhere('area', ''));
        } else {
            $query->where('area', $areaName);
        }

        $updatedCount = $query->update(['assigned_to' => $finalAssignee]);
        static::clearOwnerCache();

        return response()->json([
            'success' => true,
            'message' => $finalAssignee
                ? "Area '{$areaName}' ({$updatedCount} records) assigned to {$finalAssignee}!"
                : "Area '{$areaName}' ({$updatedCount} records) returned to Unassigned Pool.",
            'updated_count' => $updatedCount,
        ]);
    }
}
