<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Models\Opportunity;
use App\Models\BuyerQualification;
use App\Models\Activity;
use App\Models\User;
use App\Services\LeadDistributionService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;

class ContactController extends Controller
{
    public function index(Request $request)
    {
        // Auto-heal on read only if explicitly requested, preventing heavy blocking queries on paginated requests
        if ($request->boolean('heal_duplicates')) {
            $duplicatePhones = Contact::select('phone')
                ->whereNotNull('phone')
                ->where('phone', '!=', '')
                ->groupBy('phone')
                ->havingRaw('count(*) > 1')
                ->pluck('phone');

            foreach ($duplicatePhones as $p) {
                static::syncDuplicateStatesForPhone($p);
            }

            $orphanedDuplicates = Contact::where('state', 'duplicate')->get();
            foreach ($orphanedDuplicates as $dup) {
                static::syncDuplicateStatesForPhone($dup->phone);
                if (!empty($dup->secondary_phone)) {
                    static::syncDuplicateStatesForPhone($dup->secondary_phone);
                }
            }
        }

        $tab = $request->get('tab', 'all');

        if ($tab === 'deleted') {
            $query = Contact::onlyTrashed()->with([
                'opportunities.buyerQualification',
                'opportunities.activities' => function($q) {
                    $q->where('type', 'call')->latest()->limit(1);
                },
                'activities' => function($q) {
                    $q->latest()->limit(5);
                }
            ])->withCount('opportunities');
        } else {
            $query = Contact::with([
                'opportunities.buyerQualification',
                'opportunities.activities' => function($q) {
                    $q->where('type', 'call')->latest()->limit(1);
                },
                'activities' => function($q) {
                    $q->latest()->limit(5);
                }
            ])->withCount('opportunities');
        }

        // Apply Tab Filter Logic
        if ($tab === 'unassigned') {
            $query->where(function($q) {
                $q->where(function($sub) {
                    $sub->whereNull('contacts.assigned_to')
                        ->orWhere('contacts.assigned_to', '')
                        ->orWhere('contacts.assigned_to', 'Unassigned');
                })->where(function($sub) {
                    $sub->whereDoesntHave('opportunities')
                        ->orWhereHas('opportunities', function($oppQ) {
                            $oppQ->whereNull('current_owner_name')
                                 ->orWhere('current_owner_name', '')
                                 ->orWhere('current_owner_name', 'Unassigned');
                        });
                });
            });
        } elseif ($tab === 'new' || $tab === 'uncontacted') {
            // New / Uncontacted: Inbound leads that have not been called yet
            $query->where(function($q) {
                $q->where('contacts.is_imported', false)
                  ->orWhereNull('contacts.is_imported');
            });
            $query->whereDoesntHave('activities', function($actQ) {
                $actQ->where('type', 'call');
            })->whereDoesntHave('opportunities.activities', function($actQ) {
                $actQ->where('type', 'call');
            });
        } elseif ($tab === 'lead_pool' || $tab === 'lead-pool') {
            // Lead Pool: Leads originating from Lead Pool (imported)
            $query->where('contacts.is_imported', true);
        } elseif ($tab === 'contacted') {
            // Contacted: At least 1 call activity logged
            $query->where(function($q) {
                $q->whereHas('activities', function($actQ) {
                    $actQ->where('type', 'call');
                })->orWhereHas('opportunities.activities', function($actQ) {
                    $actQ->where('type', 'call');
                });
            });
        } elseif ($tab === 'overdue') {
            $query->where(function($q) {
                $q->where(function($cq) {
                    $cq->where('contacts.is_imported', false)
                       ->where(function($subC) {
                           $subC->where('contacts.sla_status', 'overdue')
                                ->orWhere(function($sub) {
                                    $sub->whereNotNull('contacts.next_action_due_at')
                                        ->where('contacts.next_action_due_at', '<', now());
                                });
                       });
                })->orWhereHas('opportunities', function($oppQ) {
                    $oppQ->where('sla_status', 'overdue')
                         ->orWhere(function($sub) {
                             $sub->whereNotNull('next_action_due_at')
                                 ->where('next_action_due_at', '<', now());
                         });
                });
            });
        } elseif ($tab === 'assigned') {
            $query->where(function($q) {
                $q->where(function($sub) {
                    $sub->whereNotNull('contacts.assigned_to')
                        ->where('contacts.assigned_to', '!=', '')
                        ->where('contacts.assigned_to', '!=', 'Unassigned');
                })->orWhereHas('opportunities', function($oppQ) {
                    $oppQ->whereNotNull('current_owner_name')
                         ->where('current_owner_name', '!=', '')
                         ->where('current_owner_name', '!=', 'Unassigned');
                });
            });
        } elseif ($tab === 'duplicate') {
            $query->where('contacts.state', 'duplicate');
        } elseif ($tab === 'qualified') {
            $query->whereNotNull('contacts.qualified_by')->where('contacts.qualified_by', '!=', '');
        } elseif ($tab === 'opportunities' || $tab === 'opp_quickview') {
            $query->whereHas('opportunities');
        } elseif ($tab === 'all') {
            // 'all' tab displays all leads (primary and duplicate inquiries)
            // On Leads Desk, 'All Leads' tab excludes unassigned Lead Pool leads (they have their own dedicated Lead Pool tab)
            // But when filtering by Date (e.g. Today) or by a specific Advisor, include all assigned leads worked on so activity is visible
            if ($request->boolean('leads_desk')) {
                $hasDateFilter = $request->filled('date_from') || $request->filled('date_to');
                $hasAdvisorFilter = $request->filled('assigned_owner') && $request->assigned_owner !== 'all';
                if (!$hasDateFilter && !$hasAdvisorFilter) {
                    $query->where(function ($q) {
                        $q->where('contacts.is_imported', false)
                          ->orWhereNull('contacts.is_imported');
                    });
                }
            }
        }

        // Filter by Leads Desk, Inbound Only, or Imported Only
        if ($request->boolean('leads_desk')) {
            // Leads Desk shows: all live inbound leads + any imported leads that have been assigned to an advisor
            $query->where(function ($q) {
                $q->where('contacts.is_imported', false)
                  ->orWhereNull('contacts.is_imported')
                  ->orWhere(function ($sub) {
                      $sub->where('contacts.is_imported', true)
                          ->whereNotNull('contacts.assigned_to')
                          ->where('contacts.assigned_to', '!=', '')
                          ->where('contacts.assigned_to', '!=', 'Unassigned');
                  });
            });
        } elseif ($request->boolean('inbound_only') || $request->get('source_type') === 'inbound') {
            $query->where('contacts.is_imported', false);
        } elseif ($request->boolean('imported_only') || $request->get('source_type') === 'imported') {
            $query->where('contacts.is_imported', true);
        }

        if ($request->has('state') && !empty($request->state) && $request->state !== 'all') {
            $query->where('contacts.state', $request->state);
        }

        if ($request->has('availability') && !empty($request->availability) && $request->availability !== 'all') {
            if ($request->availability === 'available') {
                $query->where(function($q) {
                    $q->whereDoesntHave('opportunities')
                      ->orWhereHas('opportunities', function($oppQ) {
                          $oppQ->whereNull('current_owner_name')
                               ->orWhere('current_owner_name', '')
                               ->orWhere('current_owner_name', 'Unassigned');
                      });
                });
            } elseif ($request->availability === 'busy') {
                $query->whereHas('opportunities', function($oppQ) {
                    $oppQ->whereNotNull('current_owner_name')
                         ->where('current_owner_name', '!=', '')
                         ->where('current_owner_name', '!=', 'Unassigned');
                });
            }
        }

        // Date Range Calendar filter: matches contacts created in range OR with activity / touchpoint in range
        if ($request->filled('date_from') || $request->filled('date_to')) {
            $dateFrom = $request->date_from;
            $dateTo = $request->date_to ?: $dateFrom;

            $query->where(function ($dateSubQuery) use ($dateFrom, $dateTo) {
                // 1. Contact was created in range
                $dateSubQuery->where(function ($cq) use ($dateFrom, $dateTo) {
                    if ($dateFrom) $cq->whereDate('contacts.created_at', '>=', $dateFrom);
                    if ($dateTo) $cq->whereDate('contacts.created_at', '<=', $dateTo);
                });

                // 2. OR Contact had last_activity_at in range
                $dateSubQuery->orWhere(function ($lq) use ($dateFrom, $dateTo) {
                    if ($dateFrom) $lq->whereDate('contacts.last_activity_at', '>=', $dateFrom);
                    if ($dateTo) $lq->whereDate('contacts.last_activity_at', '<=', $dateTo);
                });

                // 3. OR Contact had call/note/stage activity logged in range
                $dateSubQuery->orWhereHas('activities', function ($actQ) use ($dateFrom, $dateTo) {
                    if ($dateFrom) $actQ->whereDate('created_at', '>=', $dateFrom);
                    if ($dateTo) $actQ->whereDate('created_at', '<=', $dateTo);
                });

                // 4. OR Associated Opportunity had activity logged in range
                $dateSubQuery->orWhereHas('opportunities.activities', function ($actQ) use ($dateFrom, $dateTo) {
                    if ($dateFrom) $actQ->whereDate('created_at', '>=', $dateFrom);
                    if ($dateTo) $actQ->whereDate('created_at', '<=', $dateTo);
                });
            });
        }

        if ($request->has('source') && !empty($request->source) && $request->source !== 'all') {
            $query->where('contacts.source', 'like', "%{$request->source}%");
        }

        $authUser = $request->user();
        $isLeadPoolBank = $request->boolean('imported_only') || $request->get('source_type') === 'imported';

        $canViewAllLeads = $authUser && (
            strtolower($authUser->role ?? '') === 'super admin' ||
            strtolower($authUser->role ?? '') === 'sales manager' ||
            strtolower($authUser->role ?? '') === 'operations coordinator' ||
            $authUser->id === 1 ||
            $authUser->hasPermission('*') ||
            $authUser->hasPermission('leads.view_all')
        );

        // Can the user view leads that are already assigned to other advisors inside Lead Pool bank?
        $canViewAssignedPoolLeads = $authUser && (
            $canViewAllLeads ||
            $authUser->hasPermission('lead_pool.view_assigned') ||
            $authUser->hasPermission('lead_pool.assign')
        );

        $targetOwner = null;
        if (!$isLeadPoolBank) {
            if (!$canViewAllLeads) {
                // Standard agent / advisor: Strictly locked to their own assigned leads on Leads desk
                $targetOwner = $authUser ? $authUser->name : 'Unassigned';
            } elseif ($request->filled('assigned_owner') && $request->assigned_owner !== 'all') {
                $targetOwner = $request->assigned_owner;
            }
        } else {
            // Inside Lead Pool Bank:
            if (!$canViewAssignedPoolLeads) {
                // If user doesn't have permission to view assigned pool leads, strictly limit to unassigned leads
                $query->where(function ($q) {
                    $q->whereNull('contacts.assigned_to')
                      ->orWhere('contacts.assigned_to', '')
                      ->orWhere('contacts.assigned_to', 'Unassigned');
                });
            } elseif ($request->filled('assigned_owner') && $request->assigned_owner !== 'all') {
                $targetOwner = $request->assigned_owner;
            }
        }

        if ($targetOwner !== null) {
            if ($targetOwner === 'unassigned') {
                $query->where(function($q) {
                    $q->where(function($sub) {
                        $sub->whereNull('contacts.assigned_to')
                            ->orWhere('contacts.assigned_to', '')
                            ->orWhere('contacts.assigned_to', 'Unassigned');
                    })->where(function($sub) {
                        $sub->whereDoesntHave('opportunities')
                            ->orWhereHas('opportunities', function($oppQ) {
                                $oppQ->whereNull('current_owner_name')
                                     ->orWhere('current_owner_name', '')
                                     ->orWhere('current_owner_name', 'Unassigned');
                            });
                    });
                });
            } else {
                if ($tab === 'qualified') {
                    $query->where('contacts.qualified_by', $targetOwner);
                } else {
                    $query->where(function($q) use ($targetOwner) {
                        $q->where('contacts.assigned_to', $targetOwner)
                          ->orWhereHas('opportunities', function($oppQ) use ($targetOwner) {
                              $oppQ->where('current_owner_name', $targetOwner);
                          });
                    });
                }
            }
        }

        // SLA Status filter
        if ($request->filled('sla_status') && $request->sla_status !== 'all') {
            $sla = $request->sla_status;
            $query->where(function($q) use ($sla) {
                $q->where('contacts.sla_status', $sla)
                  ->orWhereHas('opportunities', function($oppQ) use ($sla) {
                      $oppQ->where('sla_status', $sla);
                  });
            });
        }

        // Pipeline Stage filter
        if ($request->filled('stage') && $request->stage !== 'all') {
            if ($request->stage === 'no_deal') {
                $query->whereDoesntHave('opportunities', function($oppQ) {
                    $oppQ->whereNotIn('stage', ['closed_won', 'closed_lost']);
                });
            } else {
                $stage = $request->stage;
                $query->whereHas('opportunities', function($oppQ) use ($stage) {
                    $oppQ->where('stage', $stage);
                });
            }
        }

        // Call Outcome filter (Strictly matches the lead's single LATEST call activity outcome)
        if ($request->filled('call_outcome') && $request->call_outcome !== 'all') {
            $selectedOutcome = $request->call_outcome;

            if ($selectedOutcome === 'deal') {
                $query->has('opportunities');
            } elseif ($selectedOutcome === 'lead_pool') {
                $query->where('contacts.is_imported', true)
                      ->whereDoesntHave('activities', function($actQ) {
                          $actQ->where('type', 'call')->orWhereNotNull('call_outcome');
                      })->whereDoesntHave('opportunities.activities', function($actQ) {
                          $actQ->where('type', 'call')->orWhereNotNull('call_outcome');
                      });
            } elseif ($selectedOutcome === 'uncontacted') {
                $query->whereDoesntHave('activities', function($actQ) {
                    $actQ->where('type', 'call')->orWhereNotNull('call_outcome');
                })->whereDoesntHave('opportunities.activities', function($actQ) {
                    $actQ->where('type', 'call')->orWhereNotNull('call_outcome');
                });
            } else {
                // Correlated subquery to resolve the single latest call outcome for this contact
                $latestCallSub = Activity::select('call_outcome')
                    ->where(function($q) {
                        $q->whereColumn('activities.contact_id', 'contacts.id')
                          ->orWhereExists(function($oppQ) {
                              $oppQ->select(DB::raw(1))
                                   ->from('opportunities')
                                   ->whereColumn('opportunities.id', 'activities.opportunity_id')
                                   ->whereColumn('opportunities.contact_id', 'contacts.id');
                          });
                    })
                    ->where(function($q) {
                        $q->where('activities.type', 'call')
                          ->orWhereNotNull('activities.call_outcome');
                    })
                    ->orderByDesc('activities.id')
                    ->limit(1);

                if ($selectedOutcome === 'Not Interested') {
                    $query->where($latestCallSub, 'like', '%Not Interested%');
                } elseif ($selectedOutcome === 'Interested') {
                    $query->where(function($q) use ($latestCallSub) {
                        $q->where(function($sub) use ($latestCallSub) {
                            $sub->where($latestCallSub, 'like', '%Interested%')
                                ->orWhere($latestCallSub, 'like', '%Viewing%')
                                ->orWhere($latestCallSub, 'like', '%Meeting%');
                        })->where($latestCallSub, 'not like', '%Not Interested%');
                    });
                } elseif ($selectedOutcome === 'Follow-up') {
                    $query->where(function($q) use ($latestCallSub) {
                        $q->where($latestCallSub, 'like', '%Follow-up%')
                          ->orWhere($latestCallSub, 'like', '%Follow up%');
                    });
                } elseif ($selectedOutcome === 'Callback') {
                    $query->where($latestCallSub, 'like', '%Callback%');
                } elseif ($selectedOutcome === 'No Answer') {
                    $query->where(function($q) use ($latestCallSub) {
                        $q->where($latestCallSub, 'like', '%No Answer%')
                          ->orWhere($latestCallSub, 'like', '%Voicemail%');
                    });
                } elseif ($selectedOutcome === 'Wrong Number') {
                    $query->where(function($q) use ($latestCallSub) {
                        $q->where($latestCallSub, 'like', '%Wrong Number%')
                          ->orWhere($latestCallSub, 'like', '%Invalid%');
                    });
                } elseif ($selectedOutcome === 'Real Estate Agent') {
                    $query->where(function($q) use ($latestCallSub) {
                        $q->where($latestCallSub, 'like', '%Real Estate%')
                          ->orWhere($latestCallSub, 'like', '%Agent%')
                          ->orWhere($latestCallSub, 'like', '%Broker%');
                    });
                } else {
                    $query->where($latestCallSub, 'like', "%{$selectedOutcome}%");
                }
            }
        }

        // Lead Type filter (Paid / Organic / Warm)
        if ($request->filled('lead_type') && $request->lead_type !== 'all') {
            $lt = trim($request->lead_type);
            if (strtolower($lt) === 'warm') {
                $query->where(function($q) {
                    $q->where('contacts.lead_type', 'like', 'Warm')
                      ->orWhere(function($sub) {
                          $sub->where('contacts.is_imported', true)
                              ->where(function($s) {
                                  $s->whereNull('contacts.lead_type')
                                    ->orWhere('contacts.lead_type', '')
                                    ->orWhere('contacts.lead_type', 'Organic');
                              });
                      });
                });
            } elseif (strtolower($lt) === 'organic') {
                $query->where(function($q) {
                    $q->where(function($sub) {
                        $sub->where('contacts.lead_type', 'like', 'Organic')
                            ->where(function($s) {
                                $s->where('contacts.is_imported', false)
                                  ->orWhereNull('contacts.is_imported');
                            });
                    })->orWhere(function($sub) {
                        $sub->where(function($s) {
                            $s->where('contacts.is_imported', false)
                              ->orWhereNull('contacts.is_imported');
                        })->where(function($s2) {
                            $s2->whereNull('contacts.lead_type')
                               ->orWhere('contacts.lead_type', '');
                        });
                    });
                });
            } else {
                $query->where('contacts.lead_type', 'like', "%{$lt}%");
            }
        }

        // Advanced Lead Origin & Channel Source filters
        if ($request->filled('sub_source') && $request->sub_source !== 'all') {
            $sub = $request->sub_source;
            $query->where('contacts.source', 'like', "%{$sub}%");
        }

        // Advanced Opportunity & Property Preferences filters
        $hasOppFilters = ($request->filled('opportunity_type') && $request->opportunity_type !== 'all')
            || ($request->filled('temperature') && $request->temperature !== 'all')
            || ($request->filled('payment_method') && $request->payment_method !== 'all')
            || ($request->filled('developer') && $request->developer !== 'all')
            || ($request->filled('community') && $request->community !== 'all')
            || ($request->filled('project') && $request->project !== 'all')
            || ($request->filled('property_type') && $request->property_type !== 'all')
            || ($request->filled('bedrooms') && $request->bedrooms !== 'all')
            || ($request->filled('project_property') && $request->project_property !== 'all')
            || ($request->filled('budget_min') && is_numeric($request->budget_min))
            || ($request->filled('budget_max') && is_numeric($request->budget_max));

        if ($hasOppFilters) {
            $query->whereHas('opportunities', function($oppQ) use ($request) {
                if ($request->filled('opportunity_type') && $request->opportunity_type !== 'all') {
                    $oppQ->where('opportunity_type', $request->opportunity_type);
                }
                if ($request->filled('temperature') && $request->temperature !== 'all') {
                    $oppQ->where('temperature', $request->temperature);
                }
                if ($request->filled('payment_method') && $request->payment_method !== 'all') {
                    $pm = $request->payment_method;
                    $oppQ->where(function($q) use ($pm) {
                        $q->where('cash_or_finance', $pm)
                          ->orWhereHas('buyerQualification', function($bq) use ($pm) {
                              $bq->where('cash_or_finance', $pm);
                          });
                    });
                }
                if ($request->filled('developer') && $request->developer !== 'all') {
                    $dev = $request->developer;
                    $oppQ->where(function($q) use ($dev) {
                        $q->where('developer', $dev)
                          ->orWhereHas('buyerQualification', function($bq) use ($dev) {
                              $bq->where('developer', $dev);
                          });
                    });
                }
                if ($request->filled('community') && $request->community !== 'all') {
                    $comm = $request->community;
                    $oppQ->where(function($q) use ($comm) {
                        $q->where('community', 'like', "%{$comm}%")
                          ->orWhereHas('buyerQualification', function($bq) use ($comm) {
                              $bq->where('community', 'like', "%{$comm}%");
                          });
                    });
                }
                if ($request->filled('project') && $request->project !== 'all') {
                    $proj = $request->project;
                    $oppQ->where(function($q) use ($proj) {
                        $q->where('project', 'like', "%{$proj}%")
                          ->orWhereHas('buyerQualification', function($bq) use ($proj) {
                              $bq->where('project', 'like', "%{$proj}%");
                          });
                    });
                }
                if ($request->filled('property_type') && $request->property_type !== 'all') {
                    $pt = $request->property_type;
                    $oppQ->where(function($q) use ($pt) {
                        $q->where('project_property', 'like', "%{$pt}%")
                          ->orWhereHas('buyerQualification', function($bq) use ($pt) {
                              $bq->where('property_type', 'like', "%{$pt}%");
                          });
                    });
                }
                if ($request->filled('bedrooms') && $request->bedrooms !== 'all') {
                    $beds = $request->bedrooms;
                    $oppQ->where(function($q) use ($beds) {
                        $q->where('bedrooms', $beds)
                          ->orWhereHas('buyerQualification', function($bq) use ($beds) {
                              $bq->where('bedrooms', $beds);
                          });
                    });
                }
                if ($request->filled('project_property') && $request->project_property !== 'all') {
                    $spec = $request->project_property;
                    $oppQ->where(function($q) use ($spec) {
                        $q->where('project_property', 'like', "%{$spec}%")
                          ->orWhereHas('buyerQualification', function($bq) use ($spec) {
                              $bq->where('project_property', 'like', "%{$spec}%");
                          });
                    });
                }
                if ($request->filled('budget_min') && is_numeric($request->budget_min)) {
                    $oppQ->where(function($q) use ($request) {
                        $q->where('budget_max', '>=', (float) $request->budget_min)
                          ->orWhere('budget_min', '>=', (float) $request->budget_min);
                    });
                }
                if ($request->filled('budget_max') && is_numeric($request->budget_max)) {
                    $oppQ->where(function($q) use ($request) {
                        $q->where('budget_min', '<=', (float) $request->budget_max)
                          ->orWhere('budget_max', '<=', (float) $request->budget_max);
                    });
                }
            });
        }

        if ($request->has('search') && !empty($request->search)) {
            $search = $request->search;
            $query->where(function($q) use ($search) {
                $q->where('contacts.name', 'like', "%{$search}%")
                  ->orWhere('contacts.phone', 'like', "%{$search}%")
                  ->orWhere('contacts.secondary_phone', 'like', "%{$search}%")
                  ->orWhere('contacts.email', 'like', "%{$search}%");
            });
        }

        $sortBy = $request->get('sort_by');
        $sortOrder = strtolower($request->get('sort_order', 'desc')) === 'asc' ? 'asc' : 'desc';

        // 1. Direct Contact Columns
        $contactDirectMap = [
            'name' => 'name',
            'phone' => 'phone',
            'secondary_phone' => 'secondary_phone',
            'email' => 'email',
            'nationality' => 'nationality',
            'source' => 'source',
            'lead_type' => 'lead_type',
            'state' => 'state',
            'created_at' => 'created_at',
            'updated_at' => 'updated_at',
        ];

        // 2. Direct Opportunity Columns
        $oppDirectMap = [
            'opportunity' => 'stage',
            'stage' => 'stage',
            'opportunity_type' => 'opportunity_type',
            'budget_min' => 'budget_min',
            'budget_max' => 'budget_max',
            'key_requirement' => 'key_requirement',
            'next_action' => 'next_action',
            'next_action_due_at' => 'next_action_due_at',
            'sla' => 'sla_status',
            'sla_status' => 'sla_status',
        ];

        // 3. Buyer Qualifications Property Specs Columns
        $buyerQualMap = [
            'developer' => 'developer',
            'community' => 'community',
            'project' => 'project',
            'project_property' => 'project_property',
            'bedrooms' => 'bedrooms',
            'cash_or_finance' => 'cash_or_finance',
        ];

        $isIndividualAgent = !empty($targetOwner) && $targetOwner !== 'all' && strtolower($targetOwner) !== 'unassigned';
        $isNewLeadsTab = ($tab === 'new' || $tab === 'uncontacted');

        if (!empty($sortBy) && isset($contactDirectMap[$sortBy])) {
            $col = $contactDirectMap[$sortBy];
            if ($col === 'created_at') {
                if ($isIndividualAgent && $isNewLeadsTab) {
                    $query->orderByRaw("COALESCE(contacts.assigned_at, contacts.created_at) {$sortOrder}");
                } else {
                    $query->orderBy("contacts.created_at", $sortOrder);
                }
            } else {
                $query->orderBy("contacts.{$col}", $sortOrder);
            }
        } elseif ($sortBy === 'assigned_owner') {
            $query->orderByRaw("COALESCE(NULLIF(contacts.assigned_to, 'Unassigned'), '') {$sortOrder}");
        } elseif ($sortBy === 'sub_source') {
            $query->orderByRaw("COALESCE(contacts.utm_source, contacts.source, '') {$sortOrder}");
        } elseif ($sortBy === 'utm_campaign') {
            $query->orderByRaw("COALESCE(contacts.utm_campaign, '') {$sortOrder}");
        } elseif ($sortBy === 'call_status') {
            $query->orderBy(
                Activity::select('call_outcome')
                    ->where(function($q) {
                        $q->whereColumn('activities.contact_id', 'contacts.id')
                          ->orWhereExists(function($oppQ) {
                              $oppQ->select(DB::raw(1))
                                   ->from('opportunities')
                                   ->whereColumn('opportunities.id', 'activities.opportunity_id')
                                   ->whereColumn('opportunities.contact_id', 'contacts.id');
                          });
                    })
                    ->where(function($q) {
                        $q->where('activities.type', 'call')
                          ->orWhereNotNull('activities.call_outcome');
                    })
                    ->orderByDesc('activities.id')
                    ->limit(1),
                $sortOrder
            );
        } elseif (!empty($sortBy) && isset($oppDirectMap[$sortBy])) {
            $oppCol = $oppDirectMap[$sortBy];
            $query->orderBy(
                Opportunity::select($oppCol)
                    ->whereColumn('opportunities.contact_id', 'contacts.id')
                    ->latest('id')
                    ->limit(1),
                $sortOrder
            );
        } elseif (!empty($sortBy) && isset($buyerQualMap[$sortBy])) {
            $bqCol = $buyerQualMap[$sortBy];
            $query->orderBy(
                BuyerQualification::select("buyer_qualifications.{$bqCol}")
                    ->join('opportunities', 'opportunities.id', '=', 'buyer_qualifications.opportunity_id')
                    ->whereColumn('opportunities.contact_id', 'contacts.id')
                    ->latest('buyer_qualifications.id')
                    ->limit(1),
                $sortOrder
            );
        } else {
            // Default Sort: If individual agent portal on New Leads tab, latest assigned first; otherwise fresh new incoming created_at first
            if ($isIndividualAgent && $isNewLeadsTab) {
                $query->orderByRaw("COALESCE(contacts.assigned_at, contacts.created_at) desc");
            } else {
                $query->orderBy("contacts.created_at", "desc");
            }
        }

        $query->orderBy('contacts.id', 'desc');

        $perPage = max(1, min((int) $request->get('per_page', 20), 500));
        $contacts = $query->paginate($perPage);

        // Stats calculation for Top KPI Cards & Tab Badge Counts
        $isLeadsDesk = $request->boolean('leads_desk');
        $isInboundOnly = $request->boolean('inbound_only') || $request->get('source_type') === 'inbound';
        $isImportedOnly = $request->boolean('imported_only') || $request->get('source_type') === 'imported';
        $baseCountQuery = Contact::query();
        if ($isLeadsDesk) {
            $baseCountQuery->where(function ($q) {
                $q->where('is_imported', false)
                  ->orWhereNull('is_imported')
                  ->orWhere(function ($sub) {
                      $sub->where('is_imported', true)
                          ->whereNotNull('assigned_to')
                          ->where('assigned_to', '!=', '')
                          ->where('assigned_to', '!=', 'Unassigned');
                  });
            });
        } elseif ($isInboundOnly) {
            $baseCountQuery->where('is_imported', false);
        } elseif ($isImportedOnly) {
            $baseCountQuery->where('is_imported', true);
            if (!$canViewAssignedPoolLeads) {
                $baseCountQuery->where(function ($q) {
                    $q->whereNull('assigned_to')
                      ->orWhere('assigned_to', '')
                      ->orWhere('assigned_to', 'Unassigned');
                });
            }
        }
        if ($targetOwner !== null) {
            if ($targetOwner === 'unassigned') {
                $baseCountQuery->where(function($q) {
                    $q->where(function($sub) {
                        $sub->whereNull('assigned_to')
                            ->orWhere('assigned_to', '')
                            ->orWhere('assigned_to', 'Unassigned');
                    })->where(function($sub) {
                        $sub->whereDoesntHave('opportunities')
                            ->orWhereHas('opportunities', function($oppQ) {
                                $oppQ->whereNull('current_owner_name')
                                     ->orWhere('current_owner_name', '')
                                     ->orWhere('current_owner_name', 'Unassigned');
                            });
                    });
                });
            } else {
                $baseCountQuery->where(function($q) use ($targetOwner) {
                    $q->where('assigned_to', $targetOwner)
                      ->orWhereHas('opportunities', function($oppQ) use ($targetOwner) {
                          $oppQ->where('current_owner_name', $targetOwner);
                      });
                });
            }
        }

        // Apply Date Range Calendar filter to baseCountQuery so tab badges match active date filter
        if ($request->filled('date_from') || $request->filled('date_to')) {
            $dateFrom = $request->date_from;
            $dateTo = $request->date_to ?: $dateFrom;

            $baseCountQuery->where(function ($dateSubQuery) use ($dateFrom, $dateTo) {
                // 1. Contact was created in range
                $dateSubQuery->where(function ($cq) use ($dateFrom, $dateTo) {
                    if ($dateFrom) $cq->whereDate('contacts.created_at', '>=', $dateFrom);
                    if ($dateTo) $cq->whereDate('contacts.created_at', '<=', $dateTo);
                });

                // 2. OR Contact had last_activity_at in range
                $dateSubQuery->orWhere(function ($lq) use ($dateFrom, $dateTo) {
                    if ($dateFrom) $lq->whereDate('contacts.last_activity_at', '>=', $dateFrom);
                    if ($dateTo) $lq->whereDate('contacts.last_activity_at', '<=', $dateTo);
                });

                // 3. OR Contact had call/note/stage activity logged in range
                $dateSubQuery->orWhereHas('activities', function ($actQ) use ($dateFrom, $dateTo) {
                    if ($dateFrom) $actQ->whereDate('created_at', '>=', $dateFrom);
                    if ($dateTo) $actQ->whereDate('created_at', '<=', $dateTo);
                });

                // 4. OR Associated Opportunity had activity logged in range
                $dateSubQuery->orWhereHas('opportunities.activities', function ($actQ) use ($dateFrom, $dateTo) {
                    if ($dateFrom) $actQ->whereDate('created_at', '>=', $dateFrom);
                    if ($dateTo) $actQ->whereDate('created_at', '<=', $dateTo);
                });
            });
        }

        $unassignedCount = (clone $baseCountQuery)->where(function($q) {
            $q->where(function($sub) {
                $sub->whereNull('assigned_to')
                    ->orWhere('assigned_to', '')
                    ->orWhere('assigned_to', 'Unassigned');
            })->where(function($sub) {
                $sub->whereDoesntHave('opportunities')
                    ->orWhereHas('opportunities', function($oppQ) {
                        $oppQ->whereNull('current_owner_name')
                             ->orWhere('current_owner_name', '')
                             ->orWhere('current_owner_name', 'Unassigned');
                    });
            });
        })->count();

        $assignedCount = (clone $baseCountQuery)->where(function($q) {
            $q->where(function($sub) {
                $sub->whereNotNull('assigned_to')
                    ->where('assigned_to', '!=', '')
                    ->where('assigned_to', '!=', 'Unassigned');
            })->orWhereHas('opportunities', function($oppQ) {
                $oppQ->whereNotNull('current_owner_name')
                     ->where('current_owner_name', '!=', '')
                     ->where('current_owner_name', '!=', 'Unassigned');
            });
        })->count();

        $newUncontactedQuery = (clone $baseCountQuery)
            ->where(function($q) {
                $q->where('is_imported', false)
                  ->orWhereNull('is_imported');
            })
            ->whereDoesntHave('activities', function($actQ) {
                $actQ->where('type', 'call');
            })->whereDoesntHave('opportunities.activities', function($actQ) {
                $actQ->where('type', 'call');
            });
        $newUncontactedCount = $newUncontactedQuery->count();

        $leadPoolCount = (clone $baseCountQuery)
            ->where('is_imported', true)
            ->count();

        $contactedCount = (clone $baseCountQuery)->where(function($q) {
            $q->whereHas('activities', function($actQ) {
                $actQ->where('type', 'call');
            })->orWhereHas('opportunities.activities', function($actQ) {
                $actQ->where('type', 'call');
            });
        })->count();

        $contactedTodayCount = (clone $baseCountQuery)->where(function($q) {
            $q->whereHas('activities', function($actQ) {
                $actQ->where('type', 'call')->whereDate('created_at', now()->toDateString());
            })->orWhereHas('opportunities.activities', function($actQ) {
                $actQ->where('type', 'call')->whereDate('created_at', now()->toDateString());
            });
        })->count();

        $overdueCount = (clone $baseCountQuery)->where(function($q) {
            $q->where(function($cq) {
                $cq->where('contacts.is_imported', false)
                   ->where(function($subC) {
                       $subC->where('contacts.sla_status', 'overdue')
                            ->orWhere(function($sub) {
                                $sub->whereNotNull('contacts.next_action_due_at')
                                    ->where('contacts.next_action_due_at', '<', now());
                            });
                   });
            })->orWhereHas('opportunities', function($oppQ) {
                $oppQ->where('sla_status', 'overdue')
                     ->orWhere(function($sub) {
                         $sub->whereNotNull('next_action_due_at')
                             ->where('next_action_due_at', '<', now());
                     });
            });
        })->count();

        $stats = [
            'total' => (clone $baseCountQuery)->count(),
            'available' => (clone $baseCountQuery)->where('state', 'available')->count(),
            'active' => (clone $baseCountQuery)->where('state', 'active')->count(),
            'reactivation' => (clone $baseCountQuery)->where('state', 'reactivation')->count(),
            'duplicates' => (clone $baseCountQuery)->where('state', 'duplicate')->count(),
            'new_leads' => $newUncontactedCount,
            'lead_pool' => $leadPoolCount,
            'contacted' => $contactedCount,
            'contacted_today' => $contactedTodayCount,
            'overdue' => $overdueCount,
            'unassigned' => $unassignedCount,
            'inbound_total' => Contact::where('is_imported', false)->count(),
            'inbound_unassigned' => Contact::where('is_imported', false)->where(function($q) {
                $q->where(function($sub) {
                    $sub->whereNull('assigned_to')
                        ->orWhere('assigned_to', '')
                        ->orWhere('assigned_to', 'Unassigned');
                })->where(function($sub) {
                    $sub->whereDoesntHave('opportunities')
                        ->orWhereHas('opportunities', function($oppQ) {
                            $oppQ->whereNull('current_owner_name')
                                 ->orWhere('current_owner_name', '')
                                 ->orWhere('current_owner_name', 'Unassigned');
                        });
                });
            })->count(),
            'inbound_portals' => Contact::where('is_imported', false)->where(function($q) {
                $q->where('source', 'like', '%Property Finder%')
                  ->orWhere('source', 'like', '%Bayut%')
                  ->orWhere('source', 'like', '%Dubizzle%');
            })->count(),
            'inbound_campaigns' => Contact::where('is_imported', false)->where(function($q) {
                $q->where('source', 'like', '%Meta%')
                  ->orWhere('source', 'like', '%Facebook%')
                  ->orWhere('source', 'like', '%Google%')
                  ->orWhere('source', 'like', '%Website%')
                  ->orWhereNotNull('utm_source');
            })->count(),
        ];

        $deletedQuery = Contact::onlyTrashed();
        if ($isLeadsDesk) {
            $deletedQuery->where(function ($q) {
                $q->where('is_imported', false)
                  ->orWhereNull('is_imported')
                  ->orWhere(function ($sub) {
                      $sub->where('is_imported', true)
                          ->whereNotNull('assigned_to')
                          ->where('assigned_to', '!=', '')
                          ->where('assigned_to', '!=', 'Unassigned');
                  });
            });
        } elseif ($isInboundOnly) {
            $deletedQuery->where('is_imported', false);
        } elseif ($isImportedOnly) {
            $deletedQuery->where('is_imported', true);
        }
        if ($targetOwner !== null && $targetOwner !== 'unassigned') {
            $deletedQuery->where(function($q) use ($targetOwner) {
                $q->where('assigned_to', $targetOwner)
                  ->orWhereHas('opportunities', function($oppQ) use ($targetOwner) {
                      $oppQ->where('current_owner_name', $targetOwner);
                  });
            });
        }
        $deletedCount = $deletedQuery->count();

        $hasDateFilter = $request->filled('date_from') || $request->filled('date_to');
        $hasAdvisorFilter = $request->filled('assigned_owner') && $request->assigned_owner !== 'all';

        $qualifiedCountQuery = Contact::whereNotNull('qualified_by')->where('qualified_by', '!=', '');
        if ($targetOwner !== null && $targetOwner !== 'unassigned') {
            $qualifiedCountQuery->where('qualified_by', $targetOwner);
        }
        $qualifiedCount = $qualifiedCountQuery->count();

        $tabCounts = [
            'all' => ($isLeadsDesk && !$hasDateFilter && !$hasAdvisorFilter)
                ? (clone $baseCountQuery)->where(function ($q) {
                    $q->where('is_imported', false)
                      ->orWhereNull('is_imported');
                })->count()
                : (clone $baseCountQuery)->count(),
            'unassigned' => $unassignedCount,
            'new' => $newUncontactedCount,
            'lead_pool' => $leadPoolCount,
            'contacted' => $contactedCount,
            'overdue' => $overdueCount,
            'assigned' => $assignedCount,
            'qualified' => $qualifiedCount,
            'duplicate' => (clone $baseCountQuery)->where('state', 'duplicate')->count(),
            'opportunities' => (clone $baseCountQuery)->whereHas('opportunities')->count(),
            'deleted' => $deletedCount,
        ];

        return response()->json([
            'contacts' => $contacts,
            'stats' => $stats,
            'tab_counts' => $tabCounts,
        ]);
    }

    public function show($id)
    {
        $contact = Contact::withTrashed()
            ->with([
                'opportunities.buyerQualification',
                'opportunities.sellerQualification',
                'opportunities.landlordQualification',
                'opportunities.tenantQualification',
                'opportunities.activities' => function ($q) {
                    $q->latest();
                },
                'activities' => function ($q) {
                    $q->latest();
                },
            ])
            ->findOrFail($id);

        return response()->json($contact);
    }

    public function store(Request $request)
    {
        // Auto-heal empty or invalid email from external webhooks/ads so leads are never rejected
        if (!$request->filled('email') || !filter_var($request->email, FILTER_VALIDATE_EMAIL)) {
            $nameClean = preg_replace('/[^a-zA-Z0-9]/', '.', strtolower(trim($request->name ?? 'lead')));
            $nameClean = trim($nameClean, '.');
            if (empty($nameClean)) $nameClean = 'lead';
            $phoneClean = preg_replace('/[^0-9]/', '', (string) ($request->phone ?? time()));
            if (empty($phoneClean)) $phoneClean = (string) time();
            $request->merge([
                'email' => "{$nameClean}.{$phoneClean}@fsadvisory-lead.ae"
            ]);
        }

        // Auto-map campaign_url alias to landing_page_url
        if ($request->filled('campaign_url') && !$request->filled('landing_page_url')) {
            $request->merge(['landing_page_url' => $request->campaign_url]);
        }
        if ($request->filled('landing_page_url') && !$request->filled('campaign_url')) {
            $request->merge(['campaign_url' => $request->landing_page_url]);
        }

        // Auto-map aliases for key requirement from external webhooks / n8n
        if (!$request->filled('key_requirement')) {
            $keyReqAlias = $request->input('notes') 
                ?? $request->input('specific_notes') 
                ?? $request->input('requirement') 
                ?? $request->input('requirements')
                ?? $request->input('comments') 
                ?? $request->input('comment');
            if (!empty($keyReqAlias)) {
                $request->merge(['key_requirement' => $keyReqAlias]);
            }
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'phone' => 'required|string|max:50',
            'secondary_phone' => 'nullable|string|max:255',
            'email' => 'required|email|max:255',
            'nationality' => 'nullable|string|max:100',
            'emirates_id' => 'nullable|string|max:100',
            'source' => 'nullable|string|max:100',
            'sub_source' => 'nullable|string|max:100',
            'lead_type' => 'nullable|string|max:50',
            'traffic_type' => 'nullable|string|max:50',
            'initials' => 'nullable|string|max:10',
            'utm_source' => 'nullable|string|max:255',
            'utm_medium' => 'nullable|string|max:255',
            'utm_campaign' => 'nullable|string|max:255',
            'utm_term' => 'nullable|string|max:255',
            'utm_content' => 'nullable|string|max:255',
            'landing_page_url' => 'nullable|string|max:2048',
            'campaign_url' => 'nullable|string|max:2048',
            'meta_lead_id' => 'nullable|string|max:100',
            'lead_id' => 'nullable|string|max:100',
            'fbc' => 'nullable|string|max:255',
            'fbclid' => 'nullable|string|max:255',
            'fbp' => 'nullable|string|max:255',
            'state' => 'nullable|string|max:50',
            // Opportunity & Qualification fields (optional on create)
            'opportunity_type' => 'nullable|string|max:50',
            'temperature' => 'nullable|string|max:50',
            'developer' => 'nullable|string|max:255',
            'community' => 'nullable|string|max:255',
            'project' => 'nullable|string|max:255',
            'project_property' => 'nullable|string|max:255',
            'property_type' => 'nullable|string|max:255',
            'bedrooms' => 'nullable|string|max:50',
            'budget_min' => 'nullable|numeric',
            'budget_max' => 'nullable|numeric',
            'cash_or_finance' => 'nullable|string|max:50',
            'key_requirement' => 'nullable|string|max:1000',
            'next_action' => 'nullable|string|max:500',
            'next_action_due_at' => 'nullable|date',
        ]);

        if (empty($validated['initials'])) {
            $words = explode(' ', $validated['name']);
            $initials = '';
            foreach ($words as $w) {
                $initials .= strtoupper(substr($w, 0, 1));
            }
            $validated['initials'] = substr($initials, 0, 2);
        }

        $rawSource = $validated['source'] ?? 'Database';
        if ($request->filled('sub_source')) {
            $subSource = trim($request->input('sub_source'));
            if (!empty($subSource) && !str_contains($rawSource, '(')) {
                $rawSource = "{$rawSource} ({$subSource})";
            }
        }
        $validated['source'] = $rawSource;

        // Check if phone or secondary phone already exists in DB
        $rawPhone = $validated['phone'];
        $cleanDigits = preg_replace('/\D/', '', $rawPhone);
        $last7 = strlen($cleanDigits) >= 7 ? substr($cleanDigits, -7) : '';

        $existingContact = Contact::where(function($q) use ($rawPhone, $last7, $validated) {
            $q->where('phone', $rawPhone)
              ->orWhere('secondary_phone', $rawPhone);
            if (!empty($last7)) {
                $q->orWhere('phone', 'like', "%{$last7}")
                  ->orWhere('secondary_phone', 'like', "%{$last7}");
            }
            if (!empty($validated['secondary_phone'])) {
                $sec = $validated['secondary_phone'];
                $q->orWhere('phone', $sec)->orWhere('secondary_phone', $sec);
            }
        })->first();

        $isDuplicate = (bool) $existingContact;
        if ($isDuplicate) {
            $validated['state'] = 'duplicate';
        } elseif (empty($validated['state'])) {
            $validated['state'] = 'available';
        }

        $rawLeadType = $request->input('lead_type') 
            ?? $request->input('traffic_type') 
            ?? $request->input('paid_organic') 
            ?? $request->input('lead_category')
            ?? $request->input('type');

        $leadType = 'Organic';
        if ($rawLeadType) {
            $ltLower = strtolower(trim($rawLeadType));
            if (str_contains($ltLower, 'paid')) {
                $leadType = 'Paid';
            } elseif (str_contains($ltLower, 'organic')) {
                $leadType = 'Organic';
            } else {
                $leadType = ucfirst(trim($rawLeadType));
            }
        } else {
            // Auto-detect if source or utm indicates paid
            $srcCombined = strtolower(($validated['source'] ?? '') . ' ' . ($validated['utm_medium'] ?? '') . ' ' . ($validated['utm_source'] ?? ''));
            if (str_contains($srcCombined, 'paid') || str_contains($srcCombined, 'cpc') || str_contains($srcCombined, 'meta') || str_contains($srcCombined, 'facebook ads') || str_contains($srcCombined, 'google ads')) {
                $leadType = 'Paid';
            }
        }

        $contactData = [
            'name' => $validated['name'],
            'phone' => $validated['phone'],
            'secondary_phone' => $validated['secondary_phone'] ?? null,
            'email' => $validated['email'],
            'nationality' => !empty($validated['nationality']) ? $validated['nationality'] : 'Expat / UAE Resident',
            'emirates_id' => $validated['emirates_id'] ?? null,
            'source' => $validated['source'],
            'lead_type' => $leadType,
            'initials' => $validated['initials'],
            'utm_source' => $validated['utm_source'] ?? ($request->input('sub_source') ?: null),
            'utm_medium' => $validated['utm_medium'] ?? null,
            'utm_campaign' => $validated['utm_campaign'] ?? null,
            'utm_term' => $validated['utm_term'] ?? null,
            'utm_content' => $validated['utm_content'] ?? null,
            'meta_lead_id' => $validated['meta_lead_id'] ?? ($validated['lead_id'] ?? ($request->input('meta_lead_id') ?: ($request->input('lead_id') ?: null))),
            'fbc' => $validated['fbc'] ?? ($validated['fbclid'] ?? ($request->input('fbc') ?: ($request->input('fbclid') ?: null))),
            'fbp' => $validated['fbp'] ?? ($request->input('fbp') ?: null),
            'landing_page_url' => $validated['landing_page_url'] ?? ($validated['campaign_url'] ?? null),
            'is_imported' => false,
            'state' => $validated['state'],
        ];

        $contact = Contact::create($contactData);

        // Dispatch Meta Conversions API (CAPI) event safely (never blocks lead creation)
        try {
            \App\Services\MetaCapiService::sendLeadCreated($contact);
        } catch (\Throwable $e) {}

        // Sync duplicate status for this phone
        static::syncDuplicateStatesForPhone($contact->phone);
        if (!empty($contact->secondary_phone)) {
            static::syncDuplicateStatesForPhone($contact->secondary_phone);
        }
        $contact->refresh();

        if ($contact->state !== 'duplicate') {
            // Lead Distribution: Assign directly if specific advisor explicitly provided
            $assignedOwner = $request->input('assigned_owner');
            if (!empty($assignedOwner) && $assignedOwner !== 'auto' && $assignedOwner !== 'Unassigned') {
                $contact->update([
                    'assigned_to' => $assignedOwner,
                    'assigned_at' => now(),
                    'state'       => 'assigned',
                ]);
            } else {
                // Dynamic Lead Distribution according to Master Settings scope
                $settings = LeadDistributionService::getSettings();
                if ($settings->is_enabled && $settings->apply_to_lead_pool) {
                    LeadDistributionService::autoAssignContact($contact, 'lead_pool');
                    $contact->refresh();
                }
            }
        }

        // Preserve initial inquiry preferences & key requirement as an audit activity note
        $rawKeyReq = $request->input('key_requirement');

        $inquiryDetails = [];
        if ($request->filled('developer')) $inquiryDetails[] = "Developer: {$request->developer}";
        if ($request->filled('community')) $inquiryDetails[] = "Location/Community: {$request->community}";
        if ($request->filled('project')) $inquiryDetails[] = "Project: {$request->project}";
        if ($request->filled('project_property')) $inquiryDetails[] = "Unit: {$request->project_property}";
        if ($request->filled('property_type')) $inquiryDetails[] = "Property Type: {$request->property_type}";
        if ($request->filled('bedrooms')) $inquiryDetails[] = "Beds: {$request->bedrooms}";
        if ($request->filled('budget_min') || $request->filled('budget_max')) {
            $inquiryDetails[] = "Budget: AED " . ($request->budget_min ?: '0') . " – " . ($request->budget_max ?: 'Max');
        }
        if (!empty($rawKeyReq)) {
            $inquiryDetails[] = "Notes: {$rawKeyReq}";
        }

        if (!empty($inquiryDetails)) {
            Activity::create([
                'contact_id'  => $contact->id,
                'user_name'   => 'Lead Engine',
                'type'        => 'note',
                'description' => 'Initial Inquiry Requirements: ' . implode(' | ', $inquiryDetails),
            ]);
        }

        if ($request->filled('activity_description')) {
            Activity::create([
                'contact_id' => $contact->id,
                'user_name' => $request->get('user_name', 'System Agent'),
                'type' => $request->get('activity_type', 'note'),
                'description' => $request->get('activity_description'),
            ]);
        }

        $contact->update(['last_activity_at' => now()]);

        $contact->load(['opportunities.buyerQualification', 'activities']);

        return response()->json($contact, 201);
    }


    public function update(Request $request, $id)
    {
        $contact = Contact::findOrFail($id);

        // Auto-map campaign_url alias to landing_page_url
        if ($request->filled('campaign_url') && !$request->filled('landing_page_url')) {
            $request->merge(['landing_page_url' => $request->campaign_url]);
        }
        if ($request->filled('landing_page_url') && !$request->filled('campaign_url')) {
            $request->merge(['campaign_url' => $request->landing_page_url]);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'phone' => 'required|string|max:50',
            'secondary_phone' => 'nullable|string|max:255',
            'email' => 'required|email|max:255',
            'nationality' => 'nullable|string|max:100',
            'emirates_id' => 'nullable|string|max:100',
            'source' => 'nullable|string|max:100',
            'sub_source' => 'nullable|string|max:100',
            'assigned_to' => 'nullable|string|max:100',
            'assigned_owner' => 'nullable|string|max:100',
            'utm_source' => 'nullable|string|max:255',
            'utm_medium' => 'nullable|string|max:255',
            'utm_campaign' => 'nullable|string|max:255',
            'utm_term' => 'nullable|string|max:255',
            'utm_content' => 'nullable|string|max:255',
            'landing_page_url' => 'nullable|string|max:2048',
            'campaign_url' => 'nullable|string|max:2048',
            'lead_type' => 'nullable|string|max:50',
            'traffic_type' => 'nullable|string|max:50',
        ]);

        if ($request->has('lead_type') || $request->has('traffic_type')) {
            $rawLt = $request->input('lead_type') ?? $request->input('traffic_type');
            if (!empty($rawLt)) {
                $validated['lead_type'] = str_contains(strtolower($rawLt), 'paid') ? 'Paid' : 'Organic';
            }
        }

        if (isset($validated['campaign_url'])) {
            if (!isset($validated['landing_page_url'])) {
                $validated['landing_page_url'] = $validated['campaign_url'];
            }
            unset($validated['campaign_url']);
        }

        if (!empty($validated['name'])) {
            $words = explode(' ', $validated['name']);
            $initials = '';
            foreach ($words as $w) {
                $initials .= strtoupper(substr($w, 0, 1));
            }
            $validated['initials'] = substr($initials, 0, 2);
        }

        if ($request->filled('sub_source')) {
            $subSource = trim($request->input('sub_source'));
            $rawSource = $request->input('source', $contact->source ?? 'Database');
            if (!empty($subSource) && !str_contains($rawSource, '(')) {
                $validated['source'] = "{$rawSource} ({$subSource})";
            }
        }

        $newOwner = $request->input('assigned_owner') ?? $request->input('assigned_to');
        if (!empty($newOwner) && $newOwner !== 'Unassigned' && $newOwner !== 'auto') {
            if ($contact->assigned_to !== $newOwner) {
                $assignedBy = $request->input('assigned_by') ?? ($request->user()?->name ?? 'Admin');
                Activity::create([
                    'contact_id'  => $contact->id,
                    'user_name'   => $assignedBy,
                    'type'        => 'ownership_change',
                    'description' => "Lead assigned to {$newOwner} by {$assignedBy}.",
                ]);
            }
            $validated['assigned_to'] = $newOwner;
            $validated['assigned_at'] = now();
            $validated['state'] = 'assigned';
        } elseif ($newOwner === 'auto') {
            LeadDistributionService::autoAssignContact($contact);
        }
        unset($validated['assigned_owner']);

        $contact->update($validated);

        return response()->json($contact);
    }

    public function destroy($id)
    {
        $contact = Contact::findOrFail($id);
        $phone = $contact->phone;
        $secondary = $contact->secondary_phone;
        $contact->delete();

        if ($phone) static::syncDuplicateStatesForPhone($phone);
        if ($secondary) static::syncDuplicateStatesForPhone($secondary);

        return response()->json(['message' => 'Contact moved to trash successfully.']);
    }

    public function restore($id)
    {
        $contact = Contact::onlyTrashed()->findOrFail($id);
        $phone = $contact->phone;
        $secondary = $contact->secondary_phone;
        $contact->restore();

        if ($phone) static::syncDuplicateStatesForPhone($phone);
        if ($secondary) static::syncDuplicateStatesForPhone($secondary);

        return response()->json(['message' => 'Contact restored successfully.']);
    }

    public function forceDelete($id)
    {
        $contact = Contact::onlyTrashed()->findOrFail($id);
        $phone = $contact->phone;
        $secondary = $contact->secondary_phone;
        $contact->forceDelete();

        if ($phone) static::syncDuplicateStatesForPhone($phone);
        if ($secondary) static::syncDuplicateStatesForPhone($secondary);

        return response()->json(['message' => 'Contact permanently deleted.']);
    }

    public function bulkAssign(Request $request)
    {
        $request->validate([
            'contact_ids' => 'required|array',
            'contact_ids.*' => 'integer',
            'assigned_owner' => 'required|string|max:255',
        ]);

        $ids = $request->input('contact_ids', []);
        $owner = $request->input('assigned_owner');

        if ($owner === 'auto') {
            $contacts = Contact::whereIn('id', $ids)->get();
            $assignedCount = 0;
            foreach ($contacts as $c) {
                $agent = LeadDistributionService::autoAssignContact($c);
                if ($agent) $assignedCount++;
            }
            return response()->json([
                'success' => true,
                'message' => "{$assignedCount} leads auto-distributed across available advisors.",
            ]);
        }

        $opportunities = Opportunity::whereIn('contact_id', $ids)->get();
        foreach ($opportunities as $opp) {
            $opp->update(['current_owner_name' => $owner]);
        }

        // Partition pool leads vs inbound leads for accurate lead_type setting
        Contact::whereIn('id', $ids)->where('is_imported', true)->update([
            'assigned_to' => $owner,
            'assigned_at' => now(),
            'state'       => 'assigned',
            'sla_status'  => 'on_track',
            'next_action_due_at' => null,
            'lead_type'   => 'Warm',
        ]);

        Contact::whereIn('id', $ids)->where(function($q) {
            $q->where('is_imported', false)->orWhereNull('is_imported');
        })->update([
            'assigned_to' => $owner,
            'assigned_at' => now(),
            'state'       => 'assigned',
            'sla_status'  => 'on_track',
            'next_action_due_at' => null,
        ]);

        $assignedBy = $request->input('assigned_by') ?? ($request->user()?->name ?? 'Admin');
        foreach ($ids as $cid) {
            Activity::create([
                'contact_id'  => $cid,
                'user_name'   => $assignedBy,
                'type'        => 'ownership_change',
                'description' => "Lead assigned to {$owner} by {$assignedBy}.",
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => count($ids) . " leads successfully assigned to {$owner}.",
        ]);
    }

    public function claim(Request $request, $id)
    {
        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthenticated.'], 401);
        }

        $canClaim = $authUser->hasPermission('*') || 
                    $authUser->hasPermission('lead_pool.claim') || 
                    $authUser->hasPermission('lead_pool.assign');

        if (!$canClaim) {
            return response()->json([
                'error' => 'Unauthorized: You do not have permission to claim leads from Lead Pool.'
            ], 403);
        }

        $contact = Contact::findOrFail($id);

        // Restriction: If lead is already assigned to an agent, it cannot be claimed
        if (!empty($contact->assigned_to) && $contact->assigned_to !== 'Unassigned') {
            return response()->json([
                'error' => "This lead is already assigned to {$contact->assigned_to} and cannot be claimed."
            ], 422);
        }

        $agentName = $authUser->name;
        $oldOwner = $contact->assigned_to ?: 'Unassigned';

        $updateData = [
            'assigned_to' => $agentName,
            'assigned_at' => now(),
            'state'       => 'assigned',
            'sla_status'  => 'on_track',
            'next_action_due_at' => null,
        ];
        if ($contact->is_imported) {
            $updateData['lead_type'] = 'Warm';
        }
        $contact->update($updateData);

        Opportunity::where('contact_id', $contact->id)->update([
            'current_owner_name' => $agentName,
        ]);

        Activity::create([
            'contact_id'  => $contact->id,
            'user_name'   => $agentName,
            'type'        => 'ownership_change',
            'description' => "Lead claimed from Lead Pool by {$agentName}.",
        ]);

        return response()->json([
            'success' => true,
            'message' => "Lead successfully claimed by {$agentName}!",
            'contact' => $contact->fresh(['opportunities.buyerQualification', 'activities']),
        ]);
    }

    public function bulkClaim(Request $request)
    {
        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthenticated.'], 401);
        }

        $canClaim = $authUser->hasPermission('*') || 
                    $authUser->hasPermission('lead_pool.claim') || 
                    $authUser->hasPermission('lead_pool.assign');

        if (!$canClaim) {
            return response()->json([
                'error' => 'Unauthorized: You do not have permission to claim leads from Lead Pool.'
            ], 403);
        }

        $request->validate([
            'contact_ids' => 'required|array',
            'contact_ids.*' => 'integer',
        ]);

        $ids = $request->input('contact_ids', []);
        if (empty($ids)) {
            return response()->json(['error' => 'No leads selected.'], 422);
        }

        // Restriction: Only unassigned leads can be claimed
        $unassignedIds = Contact::whereIn('id', $ids)
            ->where(function($q) {
                $q->whereNull('assigned_to')
                  ->orWhere('assigned_to', '')
                  ->orWhere('assigned_to', 'Unassigned');
            })->pluck('id')->toArray();

        if (empty($unassignedIds)) {
            return response()->json([
                'error' => 'None of the selected leads can be claimed because they are already assigned to an agent.'
            ], 422);
        }

        $skippedCount = count($ids) - count($unassignedIds);
        $ids = $unassignedIds;
        $agentName = $authUser->name;

        Opportunity::whereIn('contact_id', $ids)->update([
            'current_owner_name' => $agentName,
        ]);

        Contact::whereIn('id', $ids)->where('is_imported', true)->update([
            'assigned_to' => $agentName,
            'assigned_at' => now(),
            'state'       => 'assigned',
            'sla_status'  => 'on_track',
            'next_action_due_at' => null,
            'lead_type'   => 'Warm',
        ]);

        Contact::whereIn('id', $ids)->where(function($q) {
            $q->where('is_imported', false)->orWhereNull('is_imported');
        })->update([
            'assigned_to' => $agentName,
            'assigned_at' => now(),
            'state'       => 'assigned',
            'sla_status'  => 'on_track',
            'next_action_due_at' => null,
        ]);

        foreach ($ids as $cid) {
            Activity::create([
                'contact_id'  => $cid,
                'user_name'   => $agentName,
                'type'        => 'ownership_change',
                'description' => "Lead claimed from Lead Pool by {$agentName}.",
            ]);
        }

        $msg = count($ids) . " leads successfully claimed by {$agentName}!";
        if ($skippedCount > 0) {
            $msg .= " ({$skippedCount} already-assigned leads were skipped)";
        }

        return response()->json([
            'success' => true,
            'message' => $msg,
        ]);
    }

    public function reassign(Request $request, $id)
    {
        $request->validate([
            'assigned_owner' => 'required|string|max:255',
        ]);

        $contact = Contact::findOrFail($id);
        $newOwner = $request->input('assigned_owner');
        $oldOwner = $contact->assigned_to ?: 'Unassigned';
        $assignedBy = $request->input('assigned_by') ?? ($request->user()?->name ?? 'Admin');

        $reassignData = [
            'assigned_to' => $newOwner,
            'assigned_at' => now(),
            'state'       => 'assigned',
            'sla_status'  => 'on_track',
            'next_action_due_at' => null,
        ];
        if ($contact->is_imported) {
            $reassignData['lead_type'] = 'Warm';
        }
        $contact->update($reassignData);

        // Update all associated opportunities
        Opportunity::where('contact_id', $contact->id)->update([
            'current_owner_name' => $newOwner,
        ]);

        // Record ownership change log
        Activity::create([
            'contact_id'  => $contact->id,
            'user_name'   => $assignedBy,
            'type'        => 'ownership_change',
            'description' => "Lead re-assigned from {$oldOwner} to {$newOwner} by {$assignedBy}.",
        ]);

        return response()->json([
            'success' => true,
            'message' => "Lead successfully re-assigned to {$newOwner}.",
            'contact' => $contact->fresh(['opportunities.buyerQualification', 'activities']),
        ]);
    }

    public function bulkDelete(Request $request)
    {
        $request->validate([
            'contact_ids' => 'required|array',
            'contact_ids.*' => 'integer',
        ]);

        if ($request->boolean('permanent')) {
            return $this->bulkForceDelete($request);
        }

        $ids = $request->input('contact_ids', []);
        $contacts = Contact::whereIn('id', $ids)->get();
        $phones = [];
        foreach ($contacts as $c) {
            if ($c->phone) $phones[] = $c->phone;
            if ($c->secondary_phone) $phones[] = $c->secondary_phone;
        }

        Contact::whereIn('id', $ids)->delete();

        foreach (array_unique($phones) as $p) {
            static::syncDuplicateStatesForPhone($p);
        }

        return response()->json([
            'success' => true,
            'message' => count($ids) . " leads moved to trash.",
        ]);
    }

    public function bulkRestore(Request $request)
    {
        $request->validate([
            'contact_ids' => 'required|array',
            'contact_ids.*' => 'integer',
        ]);

        $ids = $request->input('contact_ids', []);
        $contacts = Contact::onlyTrashed()->whereIn('id', $ids)->get();
        $phones = [];
        foreach ($contacts as $c) {
            if ($c->phone) $phones[] = $c->phone;
            if ($c->secondary_phone) $phones[] = $c->secondary_phone;
        }

        Contact::onlyTrashed()->whereIn('id', $ids)->restore();

        foreach (array_unique($phones) as $p) {
            static::syncDuplicateStatesForPhone($p);
        }

        return response()->json([
            'success' => true,
            'message' => count($ids) . " leads restored successfully.",
        ]);
    }

    public function bulkForceDelete(Request $request)
    {
        $request->validate([
            'contact_ids' => 'required|array',
            'contact_ids.*' => 'integer',
        ]);

        $ids = $request->input('contact_ids', []);
        $contacts = Contact::withTrashed()->whereIn('id', $ids)->get();
        $phones = [];
        foreach ($contacts as $c) {
            if ($c->phone) $phones[] = $c->phone;
            if ($c->secondary_phone) $phones[] = $c->secondary_phone;
        }

        Contact::withTrashed()->whereIn('id', $ids)->forceDelete();

        foreach (array_unique($phones) as $p) {
            static::syncDuplicateStatesForPhone($p);
        }

        return response()->json([
            'success' => true,
            'message' => count($ids) . " leads permanently deleted.",
        ]);
    }

    /**
     * Synchronize duplicate status for contacts sharing a phone number.
     * If 0 or 1 active contact exists, it cannot be duplicate and is restored to available/assigned.
     * If multiple active contacts exist, the oldest is primary and subsequent ones are marked duplicate.
     */
    public static function syncDuplicateStatesForPhone(?string $phone)
    {
        if (empty($phone)) return;
        $cleanPhone = preg_replace('/[^\d+]/', '', $phone);
        $digits = preg_replace('/\D/', '', $phone);
        $last7 = strlen($digits) >= 7 ? substr($digits, -7) : '';

        $activeContacts = Contact::where(function($q) use ($phone, $cleanPhone, $last7) {
            $q->where('phone', $phone)
              ->orWhere('secondary_phone', $phone);
            if (!empty($cleanPhone) && strlen($cleanPhone) >= 7) {
                $q->orWhereRaw("REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '(', '') = ?", [$cleanPhone])
                  ->orWhereRaw("REPLACE(REPLACE(REPLACE(secondary_phone, ' ', ''), '-', ''), '(', '') = ?", [$cleanPhone]);
            }
            if (!empty($last7)) {
                $q->orWhere('phone', 'like', "%{$last7}")
                  ->orWhere('secondary_phone', 'like', "%{$last7}");
            }
        })
        ->orderBy('id', 'asc')
        ->get();

        $count = $activeContacts->count();

        if ($count <= 1) {
            // Only 1 (or 0) active contact remains with this phone. It CANNOT be a duplicate.
            foreach ($activeContacts as $c) {
                if ($c->state === 'duplicate') {
                    $newState = (!empty($c->assigned_to) && $c->assigned_to !== 'Unassigned') ? 'assigned' : 'available';
                    $c->update(['state' => $newState]);

                    Activity::create([
                        'contact_id'  => $c->id,
                        'user_name'   => 'Lead Engine',
                        'type'        => 'note',
                        'description' => "Duplicate status automatically cleared. Active counterpart was deleted; lead state restored to '{$newState}'.",
                    ]);
                }
            }
        } else {
            // Multiple active contacts exist.
            // Oldest active contact is primary (available / assigned)
            $primary = $activeContacts->first();
            if ($primary->state === 'duplicate') {
                $primaryState = (!empty($primary->assigned_to) && $primary->assigned_to !== 'Unassigned') ? 'assigned' : 'available';
                $primary->update(['state' => $primaryState]);
            }

            // All subsequent active contacts are marked duplicate
            foreach ($activeContacts->slice(1) as $dup) {
                if ($dup->state !== 'duplicate') {
                    $dup->update(['state' => 'duplicate']);
                }
            }
        }
    }

    /**
     * Get upcoming follow-up SLA alerts (due within 10 minutes or overdue)
     */
    public function upcomingAlerts(Request $request)
    {
        $now = Carbon::now();
        $endOfDay = $now->copy()->endOfDay();
        $user = $request->user();
        $userName = $user ? $user->name : null;
        $advisorParam = $request->query('advisor');

        // Synchronize overdue status in database for past due dates
        Opportunity::whereNotNull('next_action_due_at')
            ->where('next_action_due_at', '<', $now)
            ->where('sla_status', '!=', 'overdue')
            ->update(['sla_status' => 'overdue']);

        Contact::whereNotNull('next_action_due_at')
            ->where('is_imported', false)
            ->where('next_action_due_at', '<', $now)
            ->where('sla_status', '!=', 'overdue')
            ->update(['sla_status' => 'overdue']);

        $isSuper = $user && ($user->role === 'superadmin' || $user->role === 'admin' || $user->role === 'manager' || !empty($user->is_super_user));

        // 1. Opportunities with scheduled follow-ups (overdue past 48h OR due today)
        $oppQuery = Opportunity::with(['contact'])
            ->whereNotNull('next_action_due_at')
            ->whereNotIn('stage', ['closed_won', 'closed_lost'])
            ->where(function ($q) use ($now, $endOfDay) {
                // Due today OR overdue within past 48 hours
                $q->whereBetween('next_action_due_at', [$now, $endOfDay])
                  ->orWhere(function ($sub) use ($now) {
                      $sub->where('next_action_due_at', '<', $now)
                          ->where('next_action_due_at', '>=', $now->copy()->subHours(48));
                  });
            });

        if (!empty($advisorParam) && $advisorParam !== 'all' && $advisorParam !== 'auto') {
            $oppQuery->where(function ($q) use ($advisorParam) {
                $q->where('current_owner_name', $advisorParam)
                  ->orWhereHas('contact', function ($cq) use ($advisorParam) {
                      $cq->where('assigned_to', $advisorParam);
                  });
            });
        } else if (!$isSuper && !empty($userName)) {
            $oppQuery->where(function ($q) use ($userName) {
                $q->where('current_owner_name', $userName)
                  ->orWhereHas('contact', function ($cq) use ($userName) {
                      $cq->where('assigned_to', $userName);
                  });
            });
        }

        $opportunities = $oppQuery->orderBy('next_action_due_at', 'asc')->limit(40)->get();

        // 2. Contacts with scheduled follow-ups (pre-deal / no active deal yet, excluding cold lead pool)
        $contactQuery = Contact::where('is_imported', false)
            ->whereNotNull('next_action_due_at')
            ->where(function ($q) use ($now, $endOfDay) {
                // Due today OR overdue within past 48 hours
                $q->whereBetween('next_action_due_at', [$now, $endOfDay])
                  ->orWhere(function ($sub) use ($now) {
                      $sub->where('next_action_due_at', '<', $now)
                          ->where('next_action_due_at', '>=', $now->copy()->subHours(48));
                  });
            });

        if (!empty($advisorParam) && $advisorParam !== 'all' && $advisorParam !== 'auto') {
            $contactQuery->where('assigned_to', $advisorParam);
        } else if (!$isSuper && !empty($userName)) {
            $contactQuery->where(function ($q) use ($userName) {
                $q->where('assigned_to', $userName)
                  ->orWhereNull('assigned_to')
                  ->orWhere('assigned_to', 'Unassigned');
            });
        }

        $contactFollowUps = $contactQuery->orderBy('next_action_due_at', 'asc')->limit(40)->get();

        // Avoid duplicating if contact already has an opportunity in $opportunities
        $coveredContactIds = $opportunities->pluck('contact_id')->filter()->all();
        $filteredContacts = $contactFollowUps->reject(function ($c) use ($coveredContactIds) {
            return in_array($c->id, $coveredContactIds);
        });

        $alerts = collect();

        foreach ($opportunities as $opp) {
            $dueAt = Carbon::parse($opp->next_action_due_at);
            $isOverdue = $dueAt->isPast();
            $diffMinutes = abs((int) $dueAt->diffInMinutes($now));

            $urgency = 'upcoming';
            $statusLabel = 'Today at ' . $dueAt->format('H:i');
            if ($isOverdue) {
                $urgency = 'overdue';
                $statusLabel = $diffMinutes < 60 ? "Overdue by {$diffMinutes}m" : "Overdue by " . round($diffMinutes / 60, 1) . "h";
            } else if ($diffMinutes <= 15) {
                $urgency = 'imminent';
                $statusLabel = "Due in {$diffMinutes}m";
            }

            $rawOutcome = $opp->contact ? ($opp->contact->latest_call_outcome ?? $opp->contact->call_outcome) : null;

            $alerts->push([
                'id' => 'opp_' . $opp->id,
                'opportunity_id' => $opp->id,
                'contact_id' => $opp->contact_id,
                'contact' => $opp->contact,
                'client_name' => $opp->contact ? $opp->contact->name : 'Client',
                'phone' => $opp->contact ? $opp->contact->phone : '',
                'assigned_owner' => $opp->current_owner_name ?: ($opp->contact ? $opp->contact->assigned_to : 'Unassigned'),
                'next_action' => $opp->next_action ?: ($rawOutcome ? "{$rawOutcome} Follow-up" : 'Follow-up Call'),
                'call_outcome' => $rawOutcome,
                'next_action_due_at' => $opp->next_action_due_at,
                'is_overdue' => $isOverdue,
                'urgency' => $urgency,
                'diff_minutes' => $diffMinutes,
                'sla_status' => $opp->sla_status,
                'status_label' => $statusLabel,
            ]);
        }

        foreach ($filteredContacts as $c) {
            $dueAt = Carbon::parse($c->next_action_due_at);
            $isOverdue = $dueAt->isPast();
            $diffMinutes = abs((int) $dueAt->diffInMinutes($now));

            $urgency = 'upcoming';
            $statusLabel = 'Today at ' . $dueAt->format('H:i');
            if ($isOverdue) {
                $urgency = 'overdue';
                $statusLabel = $diffMinutes < 60 ? "Overdue by {$diffMinutes}m" : "Overdue by " . round($diffMinutes / 60, 1) . "h";
            } else if ($diffMinutes <= 15) {
                $urgency = 'imminent';
                $statusLabel = "Due in {$diffMinutes}m";
            }

            $rawOutcome = $c->latest_call_outcome ?? $c->call_outcome;

            $alerts->push([
                'id' => 'ct_' . $c->id,
                'opportunity_id' => null,
                'contact_id' => $c->id,
                'contact' => $c,
                'client_name' => $c->name ?: 'Client',
                'phone' => $c->phone ?: '',
                'assigned_owner' => $c->assigned_to ?: 'Unassigned',
                'next_action' => $c->next_action ?: ($rawOutcome ? "{$rawOutcome} Follow-up" : 'Follow-up Call'),
                'call_outcome' => $rawOutcome,
                'next_action_due_at' => $c->next_action_due_at,
                'is_overdue' => $isOverdue,
                'urgency' => $urgency,
                'diff_minutes' => $diffMinutes,
                'sla_status' => $c->sla_status,
                'status_label' => $statusLabel,
            ]);
        }

        $sortedAlerts = $alerts->sortBy(function ($item) {
            return Carbon::parse($item['next_action_due_at'])->timestamp;
        })->values();

        $unreadCount = $sortedAlerts->filter(function ($item) {
            return $item['urgency'] === 'overdue' || $item['urgency'] === 'imminent';
        })->count();

        return response()->json([
            'alerts' => $sortedAlerts,
            'count' => $sortedAlerts->count(),
            'unread_count' => $unreadCount,
            'server_time' => $now->toIso8601String(),
        ]);
    }

    /**
     * Snooze/Postpone follow-up by specified minutes (default 10)
     */
    public function snoozeFollowUp(Request $request, $id)
    {
        $validated = $request->validate([
            'minutes' => 'nullable|integer|min:1|max:1440',
            'notes' => 'nullable|string',
        ]);

        $minutes = (int) ($validated['minutes'] ?? 10);
        $contact = Contact::findOrFail($id);
        $user = $request->user();
        $userName = $user ? $user->name : 'Agent';

        $opp = Opportunity::where('contact_id', $contact->id)->latest()->first();
        $now = Carbon::now();
        $newDue = $now->copy()->addMinutes($minutes);

        if ($opp) {
            if ($opp->next_action_due_at && Carbon::parse($opp->next_action_due_at)->isFuture()) {
                $newDue = Carbon::parse($opp->next_action_due_at)->addMinutes($minutes);
            }
            $opp->next_action_due_at = $newDue;
            $opp->sla_status = 'due_soon';
            $opp->is_orphaned = false;
            $opp->save();
        }

        if ($contact->next_action_due_at && Carbon::parse($contact->next_action_due_at)->isFuture()) {
            $newDue = Carbon::parse($contact->next_action_due_at)->addMinutes($minutes);
        }
        $contact->next_action_due_at = $newDue;
        $contact->sla_status = 'due_soon';
        $contact->save();

        Activity::create([
            'contact_id' => $contact->id,
            'opportunity_id' => $opp ? $opp->id : null,
            'user_name' => $userName,
            'type' => 'note',
            'description' => "Follow-up postponed/snoozed by {$minutes} minutes by {$userName}." . (!empty($validated['notes']) ? " Note: {$validated['notes']}" : ""),
        ]);

        return response()->json([
            'success' => true,
            'message' => "Follow-up postponed by {$minutes} minutes.",
            'next_action_due_at' => $newDue->toIso8601String(),
            'sla_status' => 'due_soon',
            'contact' => $contact,
            'opportunity' => $opp,
        ]);
    }

    public function qualifyHandover(Request $request, $id)
    {
        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthenticated.'], 401);
        }

        $contact = Contact::findOrFail($id);

        $request->validate([
            'sales_manager_name' => 'nullable|string|max:255',
            'assign_to_sales_now' => 'nullable|boolean',
            'lead_type' => 'nullable|string', // buyer_tenant, seller_landlord
            'sub_type' => 'nullable|string', // buyer, tenant, seller, landlord
            'purpose' => 'nullable|string',
            'budget' => 'nullable|string',
            'property_type' => 'nullable|string',
            'preferred_locations' => 'nullable', // string or array
            'bedrooms' => 'nullable|string',
            'timeline' => 'nullable|string',
            'payment_method' => 'nullable|string',
            'preference' => 'nullable|string',
            'qualification_notes' => 'nullable|string',
            'additional_requirements' => 'nullable|string',
        ]);

        $assignNow = $request->boolean('assign_to_sales_now', true);
        $managerName = trim($request->input('sales_manager_name', ''));
        if ($assignNow && empty($managerName)) {
            return response()->json(['error' => 'Please select a Sales Manager / Agent to assign.'], 422);
        }

        $leadType = $request->input('lead_type', 'buyer_tenant');
        $subType = $request->input('sub_type', 'buyer');
        $purpose = trim($request->input('purpose', 'Investment'));
        $budgetRaw = trim($request->input('budget', ''));
        $propertyType = trim($request->input('property_type', 'Villa'));
        $bedrooms = trim($request->input('bedrooms', ''));
        $timeline = trim($request->input('timeline', 'Within 3 months'));
        $paymentMethod = trim($request->input('payment_method', 'Cash / Mortgage'));
        $preference = trim($request->input('preference', 'Ready & Off-plan'));
        $notes = trim($request->input('qualification_notes', '') ?: $request->input('additional_requirements', ''));

        // Handle locations (could be array or comma-separated string)
        $locations = $request->input('preferred_locations');
        $locationStr = '';
        if (is_array($locations)) {
            $locationStr = implode(', ', array_filter(array_map('trim', $locations)));
        } elseif (is_string($locations)) {
            $locationStr = trim($locations);
        }
        if (empty($locationStr) && $request->filled('location')) {
            $locationStr = trim($request->input('location'));
        }

        // Parse numerical budgets
        $budgetMin = null;
        $budgetMax = null;
        if (!empty($budgetRaw)) {
            // Check for range like "10,000,000 - 15,000,000" or "10M - 15M"
            $cleanBud = str_replace([',', 'AED', 'aed'], '', $budgetRaw);
            if (preg_match('/([0-9.]+)\s*(?:M|m)?\s*[-–]\s*([0-9.]+)\s*(?:M|m)?/', $cleanBud, $bm)) {
                $v1 = (float)$bm[1];
                $v2 = (float)$bm[2];
                if ($v1 < 500 && (stripos($budgetRaw, 'M') !== false || $v1 < 100)) {
                    $v1 *= 1000000;
                    $v2 *= 1000000;
                }
                $budgetMin = (int)$v1;
                $budgetMax = (int)$v2;
            } elseif (preg_match('/([0-9.]+)\s*(?:M|m)?/', $cleanBud, $bm)) {
                $v = (float)$bm[1];
                if ($v < 500 && (stripos($budgetRaw, 'M') !== false || $v < 100)) {
                    $v *= 1000000;
                }
                $budgetMin = (int)$v;
                $budgetMax = (int)$v;
            }
        }

        // Package all qualification details into structured pending payload
        $qualificationData = [
            'lead_type' => $leadType,
            'sub_type' => $subType,
            'purpose' => $purpose,
            'budget_raw' => $budgetRaw,
            'budget_min' => $budgetMin,
            'budget_max' => $budgetMax,
            'property_type' => $propertyType,
            'locations' => $locationStr,
            'bedrooms' => $bedrooms,
            'timeline' => $timeline,
            'payment_method' => $paymentMethod,
            'preference' => $preference,
            'notes' => $notes,
            'sales_manager_name' => $managerName,
            'tele_sales_agent_name' => $authUser->name ?: 'Tele Sales',
            'submitted_at' => now()->toIso8601String(),
        ];

        // Target assignee: Sales Manager
        $finalAssignee = $assignNow ? $managerName : ($contact->assigned_to ?: 'Unassigned');

        // Update contact state & assignment for Manager Review (Opportunity is created upon Manager Confirmation)
        if ($assignNow) {
            $contact->assigned_to = $finalAssignee;
            $contact->assigned_at = now();
            $contact->state = 'assigned';
        }
        $contact->qualified_by = $authUser->name ?: 'Tele Sales';
        $contact->qualified_at = now();
        $contact->qualification_status = 'pending_manager_approval';
        $contact->pending_qualification_data = $qualificationData;
        $contact->rejection_reason = null;
        $contact->last_activity_at = now();
        $contact->sla_status = 'due_soon';
        $contact->next_action = "Qualified Handover — Follow up with {$contact->name}";
        $contact->next_action_due_at = now()->addHours(4);
        $contact->save();

        // Build qualification description matching CRM standard format
        $details = [];
        $leadTypeLabel = ($leadType === 'seller_landlord') ? 'Seller / Landlord' : 'Buyer / Tenant';
        $subTypeLabel = ucfirst($subType);
        $details[] = "Lead Type: {$leadTypeLabel} ({$subTypeLabel})";
        if ($purpose) $details[] = "Purpose: {$purpose}";
        if ($budgetRaw) $details[] = "Budget: AED {$budgetRaw}";
        if ($propertyType) $details[] = "Property: {$propertyType}";
        if ($locationStr) $details[] = "Locations: {$locationStr}";
        if ($bedrooms) $details[] = "Bedrooms: {$bedrooms}";
        if ($timeline) $details[] = "Timeline: {$timeline}";
        if ($paymentMethod) $details[] = "Payment: {$paymentMethod}";
        if ($preference) $details[] = "Preference: {$preference}";
        if ($notes) $details[] = "Notes: {$notes}";
        $specsText = implode(' | ', $details);

        // Log formal audit activity
        $agentName = $authUser->name ?: 'Telesales Agent';
        Activity::create([
            'contact_id' => $contact->id,
            'opportunity_id' => null,
            'user_name' => $agentName,
            'type' => 'call',
            'call_outcome' => 'Qualified',
            'description' => "⭐ Lead Qualified by {$agentName} & Handed over to Sales Manager {$finalAssignee} for Review & Confirmation. [{$specsText}]",
        ]);

        return response()->json([
            'success' => true,
            'message' => "Lead {$contact->name} qualified and handed over to Sales Manager {$finalAssignee} for confirmation!",
            'contact' => $contact->fresh(['activities', 'opportunities']),
        ]);
    }

    /**
     * Sales Manager confirms / re-qualifies the lead and creates the Opportunity.
     */
    public function confirmHandover(Request $request, $id)
    {
        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthenticated.'], 401);
        }

        $contact = Contact::findOrFail($id);

        $request->validate([
            'assigned_agent_name' => 'nullable|string|max:255',
            'stage' => 'nullable|string|max:100',
            'budget_min' => 'nullable|numeric',
            'budget_max' => 'nullable|numeric',
            'lead_type' => 'nullable|string',
            'sub_type' => 'nullable|string',
            'property_type' => 'nullable|string',
            'locations' => 'nullable',
            'bedrooms' => 'nullable|string',
            'timeline' => 'nullable|string',
            'payment_method' => 'nullable|string',
            'preference' => 'nullable|string',
            'notes' => 'nullable|string',
        ]);

        $pending = $contact->pending_qualification_data ?: [];

        $assignedAgent = trim($request->input('assigned_agent_name', '')) 
            ?: ($contact->assigned_to ?: $authUser->name);

        $leadType = $request->input('lead_type') ?: ($pending['lead_type'] ?? 'buyer_tenant');
        $subType = $request->input('sub_type') ?: ($pending['sub_type'] ?? 'buyer');
        $oppType = ($leadType === 'seller_landlord' || $subType === 'seller' || $subType === 'landlord') ? 'seller' : 'buyer';

        $budgetMin = $request->input('budget_min') !== null ? (int)$request->input('budget_min') : ($pending['budget_min'] ?? null);
        $budgetMax = $request->input('budget_max') !== null ? (int)$request->input('budget_max') : ($pending['budget_max'] ?? null);
        $propertyType = $request->input('property_type') ?: ($pending['property_type'] ?? 'Apartment');

        $locationStr = '';
        $locations = $request->input('locations') ?: ($pending['locations'] ?? '');
        if (is_array($locations)) {
            $locationStr = implode(', ', array_filter(array_map('trim', $locations)));
        } else {
            $locationStr = trim((string)$locations);
        }

        $purpose = $request->input('purpose') ?: ($pending['purpose'] ?? 'Investment');
        $bedrooms = $request->input('bedrooms') ?: ($pending['bedrooms'] ?? '');
        $timeline = $request->input('timeline') ?: ($pending['timeline'] ?? 'Within 3 months');
        $paymentMethod = $request->input('payment_method') ?: ($pending['payment_method'] ?? 'Cash / Mortgage');
        $notes = $request->input('notes') ?: ($pending['notes'] ?? '');
        $stage = $request->input('stage', 'qualified');

        // Create or update Opportunity
        $opp = Opportunity::where('contact_id', $contact->id)->latest()->first();
        if ($opp) {
            $opp->stage = $stage;
            $opp->temperature = 'hot';
            $opp->current_owner_name = $assignedAgent;
            if ($budgetMin) $opp->budget_min = $budgetMin;
            if ($budgetMax) $opp->budget_max = $budgetMax;
            if ($notes) $opp->key_requirement = $notes;
            $opp->save();
        } else {
            $opp = Opportunity::create([
                'contact_id' => $contact->id,
                'opportunity_type' => $oppType,
                'stage' => $stage,
                'temperature' => 'hot',
                'current_owner_name' => $assignedAgent,
                'originating_agent_name' => $contact->qualified_by ?: ($authUser->name ?: 'Tele Sales'),
                'budget_min' => $budgetMin,
                'budget_max' => $budgetMax,
                'next_action' => "Confirmed Handover: Follow up on requirements with {$contact->name}",
                'next_action_due_at' => now()->addHours(24),
                'sla_status' => 'on_track',
                'is_orphaned' => false,
                'key_requirement' => $notes ?: "Looking for {$propertyType} in {$locationStr}",
            ]);
        }

        // Buyer Qualification Record
        if ($oppType === 'buyer') {
            \App\Models\BuyerQualification::updateOrCreate(
                ['opportunity_id' => $opp->id],
                [
                    'client_intent' => $purpose,
                    'purchase_timeline' => $timeline,
                    'cash_or_finance' => $paymentMethod,
                    'community' => $locationStr,
                    'property_type' => $propertyType,
                    'bedrooms' => $bedrooms,
                    'lead_score' => 90,
                    'qualification_notes' => $notes,
                ]
            );
        }

        // Update Contact
        $contact->assigned_to = $assignedAgent;
        $contact->assigned_at = now();
        $contact->qualification_status = 'approved';
        $contact->rejection_reason = null;
        $contact->last_activity_at = now();
        $contact->sla_status = 'on_track';
        $contact->next_action = "Confirmed Deal — Proceed with Opportunity #{$opp->id}";
        $contact->next_action_due_at = now()->addHours(24);
        $contact->save();

        // Audit Log Activity
        Activity::create([
            'contact_id' => $contact->id,
            'opportunity_id' => $opp->id,
            'user_name' => $authUser->name ?: 'Sales Manager',
            'type' => 'qualification',
            'description' => "✅ Handover Approved & Deal Confirmed by {$authUser->name}. Opportunity #{$opp->id} created and assigned to {$assignedAgent}.",
        ]);

        return response()->json([
            'success' => true,
            'message' => "Handover successfully approved! Opportunity #{$opp->id} created and assigned to {$assignedAgent}.",
            'contact' => $contact->fresh(['activities', 'opportunities']),
            'opportunity' => $opp,
        ]);
    }

    /**
     * Sales Manager rejects / returns the handover back to Tele Sales.
     */
    public function rejectHandover(Request $request, $id)
    {
        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthenticated.'], 401);
        }

        $contact = Contact::findOrFail($id);

        $request->validate([
            'rejection_reason' => 'required|string|max:1000',
        ]);

        $reason = trim($request->input('rejection_reason'));
        $teleSalesAgent = $contact->qualified_by ?: 'Tele Sales';

        // Reassign back to the Tele Sales agent
        $contact->assigned_to = $teleSalesAgent;
        $contact->assigned_at = now();
        $contact->qualification_status = 'rejected';
        $contact->rejection_reason = $reason;
        $contact->last_activity_at = now();
        $contact->next_action = "Handover Returned: {$reason} — Follow up again";
        $contact->next_action_due_at = now()->addHours(2);
        $contact->save();

        Activity::create([
            'contact_id' => $contact->id,
            'opportunity_id' => null,
            'user_name' => $authUser->name ?: 'Sales Manager',
            'type' => 'note',
            'description' => "❌ Handover Returned by {$authUser->name}. Reason: \"{$reason}\". Re-assigned back to {$teleSalesAgent}.",
        ]);

        return response()->json([
            'success' => true,
            'message' => "Handover returned back to {$teleSalesAgent}.",
            'contact' => $contact->fresh(['activities', 'opportunities']),
        ]);
    }

    /**
     * Dedicated Follow-Ups Desk endpoint for Tele Sales Agents & Sales Managers/Admins.
     * Lists pre-qualification callbacks, scheduled follow-ups, and overdue reminders.
     */
    public function followUps(Request $request)
    {
        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthenticated.'], 401);
        }

        $now = Carbon::now();
        $endOfDay = $now->copy()->endOfDay();

        $roleLower = strtolower($authUser->role ?? '');
        $deptLower = strtolower($authUser->department ?? '');
        $isTelesales = str_contains($roleLower, 'tele') || str_contains($deptLower, 'tele');
        $canViewAll = !$isTelesales && (
            $authUser->is_super_user ||
            in_array($roleLower, ['superadmin', 'admin', 'manager', 'sales manager', 'sales_manager']) ||
            $authUser->hasPermission('leads.view_all')
        );

        $advisorParam = $request->query('advisor');

        $query = Contact::with([
            'activities' => fn($q) => $q->latest()->limit(10),
            'opportunities' => fn($q) => $q->latest()->limit(1),
        ])
        ->whereNull('deleted_at')
        ->where(function ($q) {
            $q->whereNull('qualification_status')
              ->orWhere('qualification_status', 'rejected');
        })
        ->where(function ($q) {
            $q->whereNotNull('next_action_due_at')
              ->orWhere('next_action', 'like', '%Follow%')
              ->orWhere('next_action', 'like', '%Callback%')
              ->orWhereHas('activities', function ($actQ) {
                  $actQ->whereIn('call_outcome', ['Callback', 'Follow-up', 'Follow up', 'No Answer', 'Interested']);
              });
        });

        if (!$canViewAll) {
            $query->where('assigned_to', $authUser->name);
        } elseif (!empty($advisorParam) && $advisorParam !== 'all') {
            if ($advisorParam === 'unassigned') {
                $query->where(function ($q) {
                    $q->whereNull('assigned_to')->orWhere('assigned_to', '')->orWhere('assigned_to', 'Unassigned');
                });
            } else {
                $query->where('assigned_to', $advisorParam);
            }
        }

        if ($request->filled('search')) {
            $s = trim($request->query('search'));
            $query->where(function ($q) use ($s) {
                $q->where('name', 'like', "%{$s}%")
                  ->orWhere('phone', 'like', "%{$s}%")
                  ->orWhere('email', 'like', "%{$s}%")
                  ->orWhere('next_action', 'like', "%{$s}%");
            });
        }

        $contacts = $query->get();

        $terminalOutcomes = ['Not Interested', 'Wrong Number', 'Real Estate Agent', 'Qualified'];

        $items = $contacts->map(function ($c) use ($now, $endOfDay, $terminalOutcomes) {
            $latestCall = $c->activities->first(fn($a) => $a->type === 'call' || !empty($a->call_outcome));
            $outcome = $latestCall?->call_outcome ?: $c->latest_call_outcome;

            // Skip terminal outcomes unless explicitly scheduled for future follow-up
            if ($outcome && in_array($outcome, $terminalOutcomes, true)) {
                if (!$c->next_action_due_at || Carbon::parse($c->next_action_due_at)->isPast()) {
                    return null;
                }
            }

            $dueAt = $c->next_action_due_at ? Carbon::parse($c->next_action_due_at) : null;
            $status = 'unscheduled';
            if ($dueAt) {
                if ($dueAt->lt($now)) {
                    $status = 'overdue';
                } elseif ($dueAt->lte($endOfDay)) {
                    $status = 'today';
                } else {
                    $status = 'upcoming';
                }
            }

            return [
                'id' => $c->id,
                'name' => $c->name,
                'initials' => $c->initials,
                'phone' => $c->phone,
                'email' => $c->email,
                'source' => $c->source,
                'assigned_to' => $c->assigned_to ?: 'Unassigned',
                'state' => $c->state,
                'qualification_status' => $c->qualification_status,
                'rejection_reason' => $c->rejection_reason,
                'call_outcome' => $outcome,
                'latest_call_notes' => $latestCall?->description ?: null,
                'last_call_at' => $latestCall?->created_at ? Carbon::parse($latestCall->created_at)->toIso8601String() : null,
                'next_action' => $c->next_action ?: ($outcome ? "{$outcome} Follow-up" : 'Follow-up Call'),
                'next_action_due_at' => $dueAt ? $dueAt->toIso8601String() : null,
                'follow_up_status' => $status,
                'created_at' => $c->created_at ? $c->created_at->toIso8601String() : null,
                'contact' => $c,
            ];
        })->filter()->values();

        // Sort: overdue first, then today, then upcoming, then unscheduled
        $statusOrder = ['overdue' => 0, 'today' => 1, 'upcoming' => 2, 'unscheduled' => 3];
        $sorted = $items->sort(function ($a, $b) use ($statusOrder) {
            $sa = $statusOrder[$a['follow_up_status']] ?? 9;
            $sb = $statusOrder[$b['follow_up_status']] ?? 9;
            if ($sa !== $sb) return $sa <=> $sb;
            if ($a['next_action_due_at'] && $b['next_action_due_at']) {
                return strcmp($a['next_action_due_at'], $b['next_action_due_at']);
            }
            return strcmp($b['created_at'] ?? '', $a['created_at'] ?? '');
        })->values();

        $counts = [
            'all' => $sorted->count(),
            'overdue' => $sorted->where('follow_up_status', 'overdue')->count(),
            'today' => $sorted->where('follow_up_status', 'today')->count(),
            'upcoming' => $sorted->where('follow_up_status', 'upcoming')->count(),
            'unscheduled' => $sorted->where('follow_up_status', 'unscheduled')->count(),
            'callbacks' => $sorted->filter(fn($i) => in_array($i['call_outcome'], ['Callback', 'Follow-up', 'Follow up']))->count(),
        ];

        $advisors = $canViewAll
            ? User::where('is_active', true)->orderBy('name')->get(['id', 'name', 'role', 'department'])
            : [];

        return response()->json([
            'follow_ups' => $sorted,
            'counts' => $counts,
            'can_filter_advisor' => $canViewAll,
            'advisors' => $advisors,
        ]);
    }

    /**
     * Reschedule a follow-up to a specific date/time with optional notes.
     */
    public function rescheduleFollowUp(Request $request, $id)
    {
        $authUser = $request->user();
        if (!$authUser) {
            return response()->json(['error' => 'Unauthenticated.'], 401);
        }

        $validated = $request->validate([
            'next_action_due_at' => 'required|date',
            'next_action' => 'nullable|string|max:255',
            'notes' => 'nullable|string|max:1000',
        ]);

        $contact = Contact::findOrFail($id);
        $dueAt = Carbon::parse($validated['next_action_due_at']);
        $nextAction = !empty($validated['next_action'])
            ? trim($validated['next_action'])
            : ($contact->next_action ?: 'Scheduled Follow-up Call');

        $contact->next_action = $nextAction;
        $contact->next_action_due_at = $dueAt;
        $contact->sla_status = $dueAt->isPast() ? 'overdue' : ($dueAt->isToday() ? 'due_soon' : 'on_track');
        $contact->last_activity_at = now();
        $contact->save();

        $opp = Opportunity::where('contact_id', $contact->id)->latest()->first();
        if ($opp) {
            $opp->next_action = $nextAction;
            $opp->next_action_due_at = $dueAt;
            $opp->sla_status = $contact->sla_status;
            $opp->save();
        }

        $userName = $authUser->name ?: 'Agent';
        $notesStr = !empty($validated['notes']) ? " — Note: {$validated['notes']}" : '';
        Activity::create([
            'contact_id' => $contact->id,
            'opportunity_id' => $opp ? $opp->id : null,
            'user_name' => $userName,
            'type' => 'note',
            'description' => "📅 Follow-up rescheduled by {$userName} for " . $dueAt->format('Y-m-d H:i') . " ({$nextAction}){$notesStr}",
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Follow-up rescheduled for ' . $dueAt->format('M d, Y h:i A'),
            'contact' => $contact->fresh(['activities', 'opportunities']),
        ]);
    }
}
