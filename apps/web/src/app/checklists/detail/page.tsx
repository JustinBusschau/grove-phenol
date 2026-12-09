'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../../lib/auth';
import { ApiError, apiRequest } from '../../../lib/api-client';
import {
  ChecklistRun,
  ChecklistRunConsumable,
  ChecklistRunStep,
  MedicationStockVial,
} from '../../../lib/checklists';

function formatName(user?: { firstName: string; lastName: string }) {
  if (!user) return 'Unknown';
  return `${user.firstName} ${user.lastName}`.trim() || 'Unknown';
}

interface VialGroup {
  key: string;
  label: string;
  packSize: string;
  lotNumber: string;
  expiry: string;
  vialIds: string[];
}

// Group by pack-size variant + lot. All vials in a lot share an expiry, so a
// clinician chooses "what" and "which batch" rather than opaque vial IDs.
function groupAvailableVials(vials: MedicationStockVial[]): VialGroup[] {
  const groups = new Map<string, VialGroup>();
  for (const vial of vials) {
    const key = `${vial.variantId}:${vial.lotNumber}`;
    const existing = groups.get(key);
    if (existing) {
      existing.vialIds.push(vial.id);
    } else {
      groups.set(key, {
        key,
        label: vial.variant?.label ?? 'Stock vial',
        packSize: vial.variant?.packSize ?? 'unknown size',
        lotNumber: vial.lotNumber,
        expiry: vial.expiry,
        vialIds: [vial.id],
      });
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      a.expiry.localeCompare(b.expiry) ||
      a.label.localeCompare(b.label) ||
      a.lotNumber.localeCompare(b.lotNumber)
  );
}

function ChecklistDetail() {
  const searchParams = useSearchParams();
  const checklistId = searchParams.get('checklist');
  const [checklist, setChecklist] = useState<ChecklistRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [availableVials, setAvailableVials] = useState<MedicationStockVial[]>(
    []
  );
  const [medicationRows, setMedicationRows] = useState<string[]>(['']);
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, string>>({});
  const [administering, setAdministering] = useState(false);
  const [extraChoice, setExtraChoice] = useState<'yes' | 'no' | ''>('');
  const [extraQuantities, setExtraQuantities] = useState<
    Record<string, string>
  >({});
  const [extraReason, setExtraReason] = useState('');
  const [continuousAnswers, setContinuousAnswers] = useState<
    Record<string, 'yes' | 'no' | ''>
  >({});
  const [savingExtras, setSavingExtras] = useState(false);
  const { push } = useRouter();

  const fetchChecklist = useCallback(async () => {
    if (!checklistId) return;

    setLoadError('');
    try {
      const data = await apiRequest<ChecklistRun>(
        `/checklists/${encodeURIComponent(checklistId)}`
      );
      setChecklist(data);
      const hasRecordedExtras =
        Boolean(data.extraConsumablesReason) ||
        (data.consumables ?? []).some((item) => item.extraQuantity > 0);
      setExtraChoice(
        data.extraConsumablesChecked ? (hasRecordedExtras ? 'yes' : 'no') : ''
      );
      setExtraQuantities(
        Object.fromEntries(
          (data.consumables ?? [])
            .filter((item) => item.extraQuantity > 0)
            .map((item) => [item.consumableId, String(item.extraQuantity)])
        )
      );
      setExtraReason(data.extraConsumablesReason ?? '');
      setContinuousAnswers(
        Object.fromEntries(
          (data.consumables ?? [])
            .filter((item) => item.trackingMode === 'CONTINUOUS')
            .map((item) => [
              item.consumableId,
              item.enoughForAnotherTreatment === true
                ? 'yes'
                : item.enoughForAnotherTreatment === false
                  ? 'no'
                  : '',
            ])
        )
      );

      const medicationId = data.template?.medication?.id;
      if (medicationId) {
        try {
          const medication = await apiRequest<{
            availableVials?: MedicationStockVial[];
          }>(`/medications/${encodeURIComponent(medicationId)}`);
          const vials = (medication.availableVials ?? []).filter(
            (vial) => vial.isAvailable
          );
          setAvailableVials(vials);
          const groupKeys = new Set(
            groupAvailableVials(vials).map((group) => group.key)
          );
          setMedicationRows((current) => {
            const next = current.filter(
              (key) => key === '' || groupKeys.has(key)
            );
            return next.length > 0 ? next : [''];
          });
        } catch {
          setAvailableVials([]);
          setMedicationRows(['']);
        }
      } else {
        setAvailableVials([]);
        setMedicationRows(['']);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load checklist'
      );
    } finally {
      setLoading(false);
    }
  }, [checklistId, push]);

  useEffect(() => {
    if (!isAuthenticated()) {
      push('/login');
      return;
    }

    if (!getUser()) {
      logout();
      push(SESSION_EXPIRED_PATH);
      return;
    }

    fetchChecklist();
  }, [push, fetchChecklist]);

  const runAction = async (path: string, message: string, body?: unknown) => {
    if (!checklistId) return;

    setActionError('');
    setActionMessage('');
    try {
      await apiRequest(
        `/checklists/${encodeURIComponent(checklistId)}${path}`,
        {
          method: 'PUT',
          ...(body === undefined ? {} : { body }),
        }
      );
      setActionMessage(message);
      await fetchChecklist();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error ? error.message : 'Unable to update checklist'
      );
    }
  };

  const handleAdminister = async () => {
    if (!checklistId) return;

    setActionError('');
    setActionMessage('');

    const selectedGroups = medicationRows.filter((key) => key !== '');
    if (selectedGroups.length === 0) {
      setActionError('Select at least one medication lot and pack size.');
      return;
    }

    const groupsByKey = new Map(
      groupAvailableVials(availableVials).map((group) => [group.key, group])
    );
    const allocations = new Map<string, number>();
    const vialIds: string[] = [];
    for (const key of selectedGroups) {
      const group = groupsByKey.get(key);
      if (!group) {
        setActionError(
          'One of the selected medication lots is no longer available.'
        );
        return;
      }
      const used = allocations.get(key) ?? 0;
      const vialId = group.vialIds[used];
      if (!vialId) {
        setActionError(
          `Only ${group.vialIds.length} vial(s) of ${group.label} (${group.packSize}) lot ${group.lotNumber} are available.`
        );
        return;
      }
      allocations.set(key, used + 1);
      vialIds.push(vialId);
    }

    setAdministering(true);
    try {
      await apiRequest(
        `/checklists/${encodeURIComponent(checklistId)}/administer`,
        {
          method: 'POST',
          body: {
            selections: vialIds.map((vialId) => ({ vialId })),
          },
        }
      );
      setActionMessage('Medication administration recorded.');
      setMedicationRows(['']);
      await fetchChecklist();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to record medication administration'
      );
    } finally {
      setAdministering(false);
    }
  };

  const handleRecordExtras = async () => {
    if (!checklistId) return;

    setActionError('');
    setActionMessage('');

    const runConsumables = checklist?.consumables ?? [];
    const discreteItems = runConsumables.filter(
      (item) => item.trackingMode !== 'CONTINUOUS'
    );
    const continuousItems = runConsumables.filter(
      (item) => item.trackingMode === 'CONTINUOUS'
    );

    if (discreteItems.length > 0 && extraChoice === '') {
      setActionError('Record whether any extra consumables were used.');
      return;
    }

    for (const item of continuousItems) {
      const answer = continuousAnswers[item.consumableId];
      if (answer !== 'yes' && answer !== 'no') {
        setActionError(
          `Record whether there is enough ${item.name} for another treatment.`
        );
        return;
      }
    }

    let payload: {
      usedExtras: boolean;
      extraQuantities?: Array<{ consumableId: string; quantity: number }>;
      reason?: string;
      continuousChecks?: Array<{
        consumableId: string;
        enoughForAnotherTreatment: boolean;
      }>;
    } = { usedExtras: false };

    if (discreteItems.length > 0 && extraChoice === 'yes') {
      const quantities = discreteItems
        .map((item) => ({
          consumableId: item.consumableId,
          quantity: Number(extraQuantities[item.consumableId] ?? '0'),
        }))
        .filter((entry) => entry.quantity > 0);

      if (
        quantities.some(
          (entry) => !Number.isInteger(entry.quantity) || entry.quantity < 0
        )
      ) {
        setActionError('Extra quantities must be whole numbers of 0 or more.');
        return;
      }
      if (quantities.length === 0) {
        setActionError('Record at least one extra consumable quantity.');
        return;
      }
      if (!extraReason.trim()) {
        setActionError(
          'A reason is required when extra consumables were used.'
        );
        return;
      }
      payload = {
        ...payload,
        usedExtras: true,
        extraQuantities: quantities,
        reason: extraReason.trim(),
      };
    }

    if (continuousItems.length > 0) {
      payload = {
        ...payload,
        continuousChecks: continuousItems.map((item) => ({
          consumableId: item.consumableId,
          enoughForAnotherTreatment:
            continuousAnswers[item.consumableId] === 'yes',
        })),
      };
    }

    setSavingExtras(true);
    try {
      await apiRequest(
        `/checklists/${encodeURIComponent(checklistId)}/consumables/extra`,
        {
          method: 'PUT',
          body: payload,
        }
      );
      setActionMessage('Consumables check recorded.');
      await fetchChecklist();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to record consumables check'
      );
    } finally {
      setSavingExtras(false);
    }
  };

  const completeStepBody = (step: ChecklistRunStep) => {
    const fieldValues = (step.fields ?? [])
      .map((field) => ({
        fieldId: field.id,
        value: fieldDrafts[field.id] ?? '',
      }))
      .filter((fieldValue) => fieldValue.value.trim().length > 0);
    return fieldValues.length > 0 ? { fieldValues } : {};
  };

  const steps = checklist?.steps ?? [];
  const allStepsComplete =
    steps.length > 0 && steps.every((step) => step.isCompleted);
  const runConsumables = checklist?.consumables ?? [];
  const discreteItems = runConsumables.filter(
    (item) => item.trackingMode !== 'CONTINUOUS'
  );
  const continuousItems = runConsumables.filter(
    (item) => item.trackingMode === 'CONTINUOUS'
  );
  const extraCheckRequired =
    runConsumables.length > 0 && !checklist?.extraConsumablesChecked;

  const vialGroups = groupAvailableVials(availableVials);

  const stepOrders = new Set(steps.map((step) => step.order));
  const consumableGroups: Array<{
    key: string;
    label: string;
    items: ChecklistRunConsumable[];
  }> = [];
  for (const step of [...steps].sort((a, b) => a.order - b.order)) {
    const items = runConsumables.filter(
      (item) => item.stepOrder === step.order
    );
    if (items.length > 0) {
      consumableGroups.push({
        key: `step-${step.order}`,
        label: `Step ${step.order}: ${step.title}`,
        items,
      });
    }
  }
  const unlinkedConsumables = runConsumables.filter(
    (item) => item.stepOrder == null
  );
  if (unlinkedConsumables.length > 0) {
    consumableGroups.push({
      key: 'unlinked',
      label: 'Not linked to a step',
      items: unlinkedConsumables,
    });
  }
  const unmatchedConsumables = runConsumables.filter(
    (item) => item.stepOrder != null && !stepOrders.has(item.stepOrder)
  );
  if (unmatchedConsumables.length > 0) {
    consumableGroups.push({
      key: 'unmatched',
      label: 'Consumables for a step no longer on this run',
      items: unmatchedConsumables,
    });
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Checklist details"
        actions={
          <Button asChild variant="outline">
            <Link href="/checklists">
              <ArrowLeft aria-hidden="true" />
              Back to checklists
            </Link>
          </Button>
        }
      />

      {!checklistId && (
        <Alert variant="warning" className="mb-4">
          <AlertDescription>
            No checklist was selected. Choose one from the checklist list.
          </AlertDescription>
        </Alert>
      )}

      {loadError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}
      {actionError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}
      {actionMessage && (
        <Alert variant="success" className="mb-4">
          <AlertDescription>{actionMessage}</AlertDescription>
        </Alert>
      )}

      {loading && checklistId && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Loading checklist details...
        </p>
      )}

      {checklist && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <CardTitle>{checklist.patient.displayLabel}</CardTitle>
                <Badge variant="secondary">{checklist.status}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="font-semibold">Patient reference</dt>
                <dd>{checklist.patient.reference}</dd>
                <dt className="font-semibold">Process template</dt>
                <dd>
                  {checklist.template.name} (v{checklist.template.version})
                </dd>
                <dt className="font-semibold">Clinician</dt>
                <dd>{formatName(checklist.clinician)}</dd>
                <dt className="font-semibold">Created</dt>
                <dd>{new Date(checklist.createdAt).toLocaleString()}</dd>
                {checklist.startedAt && (
                  <>
                    <dt className="font-semibold">Started</dt>
                    <dd>{new Date(checklist.startedAt).toLocaleString()}</dd>
                  </>
                )}
                {checklist.completedAt && (
                  <>
                    <dt className="font-semibold">Completed</dt>
                    <dd>{new Date(checklist.completedAt).toLocaleString()}</dd>
                  </>
                )}
              </dl>
              {checklist.notes && (
                <p className="text-sm text-muted-foreground">
                  {checklist.notes}
                </p>
              )}

              <div className="flex flex-wrap items-start gap-2">
                {checklist.status === 'DRAFT' && (
                  <Button
                    type="button"
                    onClick={() => runAction('/start', 'Checklist started.')}
                  >
                    Start Checklist
                  </Button>
                )}
                {checklist.status === 'ACTIVE' && (
                  <div className="space-y-1">
                    <Button
                      type="button"
                      disabled={!allStepsComplete || extraCheckRequired}
                      onClick={() =>
                        runAction('/complete', 'Checklist completed.')
                      }
                    >
                      Complete Checklist
                    </Button>
                    {extraCheckRequired && (
                      <p className="text-xs text-muted-foreground">
                        Record whether any extra consumables were used before
                        completing.
                      </p>
                    )}
                  </div>
                )}
                {(checklist.status === 'DRAFT' ||
                  checklist.status === 'ACTIVE') && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => runAction('/cancel', 'Checklist cancelled.')}
                  >
                    Cancel Checklist
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Checklist Steps</CardTitle>
            </CardHeader>
            <CardContent>
              {steps.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No steps are available for this checklist.
                </p>
              ) : (
                <ol className="divide-y">
                  {steps.map((step) => {
                    const stepConsumables = runConsumables.filter(
                      (item) => item.stepOrder === step.order
                    );
                    return (
                      <li
                        key={step.id}
                        className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="text-base font-semibold leading-snug">
                            {step.title}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {step.isCompleted ? 'Complete' : 'Not complete'}
                          </p>
                          {step.description && (
                            <p className="text-sm text-muted-foreground">
                              {step.description}
                            </p>
                          )}
                          {step.notes && (
                            <p className="text-sm text-muted-foreground">
                              {step.notes}
                            </p>
                          )}
                          {step.fields && step.fields.length > 0 && (
                            <div className="space-y-3 pt-2">
                              {step.fields.map((field) =>
                                step.isCompleted ? (
                                  <p
                                    key={field.id}
                                    className="text-sm text-muted-foreground"
                                  >
                                    <strong>{field.label}:</strong>{' '}
                                    {field.value || 'Not recorded'}
                                  </p>
                                ) : checklist.status === 'ACTIVE' ? (
                                  <div
                                    key={field.id}
                                    className="space-y-2"
                                  >
                                    <Label
                                      htmlFor={`step-field-${field.id}`}
                                    >
                                      {field.label}
                                    </Label>
                                    <Input
                                      id={`step-field-${field.id}`}
                                      value={fieldDrafts[field.id] ?? ''}
                                      maxLength={500}
                                      placeholder="Optional"
                                      onChange={(event) =>
                                        setFieldDrafts((current) => ({
                                          ...current,
                                          [field.id]: event.target.value,
                                        }))
                                      }
                                    />
                                  </div>
                                ) : null
                              )}
                            </div>
                          )}
                          {stepConsumables.length > 0 && (
                            <div className="space-y-1 pt-2">
                              <p className="text-sm font-semibold">
                                Consumables
                              </p>
                              <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                                {stepConsumables.map((item) => (
                                  <li key={item.id}>
                                    {item.name}
                                    {item.trackingMode === 'CONTINUOUS'
                                      ? ' (continuous supply)'
                                      : ` x ${item.plannedQuantity}`}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                        {checklist.status === 'ACTIVE' && !step.isCompleted && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="self-start"
                            onClick={() =>
                              runAction(
                                `/steps/${encodeURIComponent(step.id)}/complete`,
                                'Step completed.',
                                completeStepBody(step)
                              )
                            }
                          >
                            Complete Step
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>

          {checklist.template.medication && (
            <Card>
              <CardHeader>
                <CardTitle>Medication Administration</CardTitle>
                <p className="text-sm text-muted-foreground">
                  {checklist.template.medication.name} (
                  {checklist.template.medication.concentration}{' '}
                  {checklist.template.medication.unit})
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                {checklist.vialSelections &&
                  checklist.vialSelections.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold">
                        Recorded administrations
                      </h4>
                      <ul className="divide-y rounded-md border">
                        {checklist.vialSelections.map((selection) => (
                          <li key={selection.id} className="space-y-0.5 px-3 py-2">
                            <p className="text-sm font-semibold">
                              {selection.label} ({selection.packSize})
                            </p>
                            <p className="text-sm text-muted-foreground">
                              Lot {selection.lotNumber} | Expiry{' '}
                              {selection.expiry} | Administered{' '}
                              {new Date(
                                selection.administeredAt
                              ).toLocaleString()}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                {checklist.status === 'ACTIVE' ? (
                  <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">
                      Choose the lot number and pack size to use. Each row
                      records one unit, so use &ldquo;Add another
                      medication&rdquo; when more than one unit is needed. The
                      oldest expiry is listed first.
                    </p>
                    {availableVials.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No available vials are in stock for this medication.
                      </p>
                    ) : (
                      <form
                        className="space-y-3"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void handleAdminister();
                        }}
                      >
                        {medicationRows.map((key, index) => (
                          <div className="space-y-2" key={index}>
                            <Label htmlFor={`medication-row-${index}`}>
                              Medication {index + 1}
                            </Label>
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="min-w-0 flex-1">
                                <NativeSelect
                                  id={`medication-row-${index}`}
                                  value={key}
                                  onChange={(event) =>
                                    setMedicationRows((current) =>
                                      current.map((value, i) =>
                                        i === index ? event.target.value : value
                                      )
                                    )
                                  }
                                  disabled={administering}
                                >
                                  <option value="">
                                    Select lot and pack size
                                  </option>
                                  {vialGroups.map((group) => (
                                    <option key={group.key} value={group.key}>
                                      {group.label} ({group.packSize}), lot{' '}
                                      {group.lotNumber}, expiry {group.expiry} (
                                      {group.vialIds.length} available)
                                    </option>
                                  ))}
                                </NativeSelect>
                              </div>
                              {medicationRows.length > 1 && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    setMedicationRows((current) =>
                                      current.filter((_, i) => i !== index)
                                    )
                                  }
                                  disabled={administering}
                                >
                                  <Trash2 aria-hidden="true" />
                                  Remove
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              setMedicationRows((current) => [...current, ''])
                            }
                            disabled={administering}
                          >
                            <Plus aria-hidden="true" />
                            Add another medication
                          </Button>
                          <Button
                            type="submit"
                            disabled={
                              administering ||
                              medicationRows.every((key) => key === '')
                            }
                          >
                            {administering
                              ? 'Recording administration...'
                              : 'Record administration'}
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Medication can be administered when the checklist is active.
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {runConsumables.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Consumables</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Discrete items are deducted when the checklist starts.
                  Continuous supplies (cream and tape) are checked at the end of
                  treatment.
                </p>
              </CardHeader>
              <CardContent className="space-y-5">
                {consumableGroups.map((group) => (
                  <div key={group.key} className="space-y-2">
                    <h4 className="text-sm font-semibold">{group.label}</h4>
                    <ul className="divide-y rounded-md border">
                      {group.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-start sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-semibold">{item.name}</p>
                            {item.trackingMode === 'CONTINUOUS' ? (
                              <>
                                <p className="text-sm text-muted-foreground">
                                  Continuous supply
                                  {item.consumable
                                    ? `, ${item.consumable.stockCount} on hand${
                                        item.consumable.isInUse
                                          ? ' (1 currently in use)'
                                          : ''
                                      }`
                                    : ''}
                                </p>
                                {item.enoughForAnotherTreatment === true && (
                                  <p className="text-sm text-muted-foreground">
                                    Enough for another treatment: Yes
                                  </p>
                                )}
                                {item.enoughForAnotherTreatment === false && (
                                  <p className="text-sm text-muted-foreground">
                                    Enough for another treatment: No
                                    {item.unitConsumed
                                      ? ' (in-use unit marked depleted)'
                                      : ''}
                                  </p>
                                )}
                              </>
                            ) : (
                              <>
                                <p className="text-sm text-muted-foreground">
                                  Planned quantity: {item.plannedQuantity}
                                </p>
                                {item.extraQuantity > 0 && (
                                  <p className="text-sm text-muted-foreground">
                                    Extra used: {item.extraQuantity}
                                  </p>
                                )}
                              </>
                            )}
                          </div>
                          {checklist.status === 'ACTIVE' &&
                            item.trackingMode !== 'CONTINUOUS' &&
                            extraChoice === 'yes' && (
                              <div className="w-full space-y-2 sm:w-40">
                                <Label htmlFor={`extra-quantity-${item.id}`}>
                                  Extra {item.name} used
                                </Label>
                                <Input
                                  id={`extra-quantity-${item.id}`}
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={
                                    extraQuantities[item.consumableId] ?? ''
                                  }
                                  onChange={(event) =>
                                    setExtraQuantities((current) => ({
                                      ...current,
                                      [item.consumableId]: event.target.value,
                                    }))
                                  }
                                />
                              </div>
                            )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}

                {checklist.extraConsumablesChecked && (
                  <p className="text-sm text-muted-foreground">
                    {checklist.extraConsumablesReason
                      ? `Extra consumables recorded: ${checklist.extraConsumablesReason}`
                      : discreteItems.length > 0
                        ? 'No extra discrete consumables were used.'
                        : 'End-of-treatment consumables check recorded.'}
                  </p>
                )}

                {checklist.status === 'ACTIVE' && (
                  <form
                    className="space-y-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void handleRecordExtras();
                    }}
                  >
                    {discreteItems.length > 0 && (
                      <fieldset className="space-y-2 rounded-md border p-3">
                        <legend className="px-1 text-sm font-medium">
                          Were any additional consumables used?
                        </legend>
                        <div className="flex gap-6">
                          <label className="flex min-h-touch items-center gap-2 text-sm">
                            <input
                              type="radio"
                              name="extra-consumables-choice"
                              value="no"
                              checked={extraChoice === 'no'}
                              onChange={() => setExtraChoice('no')}
                              disabled={savingExtras}
                              className="h-4 w-4 accent-primary"
                            />
                            No
                          </label>
                          <label className="flex min-h-touch items-center gap-2 text-sm">
                            <input
                              type="radio"
                              name="extra-consumables-choice"
                              value="yes"
                              checked={extraChoice === 'yes'}
                              onChange={() => setExtraChoice('yes')}
                              disabled={savingExtras}
                              className="h-4 w-4 accent-primary"
                            />
                            Yes
                          </label>
                        </div>
                      </fieldset>
                    )}

                    {discreteItems.length > 0 && extraChoice === 'yes' && (
                      <div className="space-y-2">
                        <Label htmlFor="extra-reason">
                          Reason for the extra consumables
                        </Label>
                        <Textarea
                          id="extra-reason"
                          value={extraReason}
                          maxLength={500}
                          rows={3}
                          placeholder="For example, dropped needle while preparing syringe"
                          onChange={(event) =>
                            setExtraReason(event.target.value)
                          }
                          disabled={savingExtras}
                        />
                      </div>
                    )}

                    {continuousItems.length > 0 && (
                      <fieldset className="space-y-3 rounded-md border p-3">
                        <legend className="px-1 text-sm font-medium">
                          Continuous supplies
                        </legend>
                        <p className="text-sm text-muted-foreground">
                          For each continuous supply, confirm whether there is
                          enough left for another treatment now that this one is
                          done.
                        </p>
                        {continuousItems.map((item) => {
                          const stock = item.consumable?.stockCount;
                          const inUse = item.consumable?.isInUse;
                          const context =
                            stock === undefined
                              ? ''
                              : `You have ${stock} unit${stock === 1 ? '' : 's'} on hand${
                                  inUse ? ', with 1 currently in use' : ''
                                }. `;
                          return (
                            <div key={item.id} className="space-y-2">
                              <p className="text-sm font-medium">
                                {context}
                                {`Is there enough ${item.name} for another treatment?`}
                              </p>
                              <div className="flex gap-6">
                                <label className="flex min-h-touch items-center gap-2 text-sm">
                                  <input
                                    type="radio"
                                    name={`continuous-${item.consumableId}`}
                                    value="yes"
                                    checked={
                                      continuousAnswers[item.consumableId] ===
                                      'yes'
                                    }
                                    onChange={() =>
                                      setContinuousAnswers((current) => ({
                                        ...current,
                                        [item.consumableId]: 'yes',
                                      }))
                                    }
                                    disabled={savingExtras}
                                    className="h-4 w-4 accent-primary"
                                  />
                                  Yes
                                </label>
                                <label className="flex min-h-touch items-center gap-2 text-sm">
                                  <input
                                    type="radio"
                                    name={`continuous-${item.consumableId}`}
                                    value="no"
                                    checked={
                                      continuousAnswers[item.consumableId] ===
                                      'no'
                                    }
                                    onChange={() =>
                                      setContinuousAnswers((current) => ({
                                        ...current,
                                        [item.consumableId]: 'no',
                                      }))
                                    }
                                    disabled={savingExtras}
                                    className="h-4 w-4 accent-primary"
                                  />
                                  No
                                </label>
                              </div>
                            </div>
                          );
                        })}
                      </fieldset>
                    )}

                    <Button
                      type="submit"
                      disabled={
                        savingExtras ||
                        (discreteItems.length > 0 &&
                          (extraChoice === '' ||
                            (extraChoice === 'yes' && !extraReason.trim()))) ||
                        continuousItems.some(
                          (item) =>
                            continuousAnswers[item.consumableId] !== 'yes' &&
                            continuousAnswers[item.consumableId] !== 'no'
                        )
                      }
                    >
                      {savingExtras
                        ? 'Recording consumables check...'
                        : 'Record consumables check'}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Audit Events</CardTitle>
            </CardHeader>
            <CardContent>
              {checklist.auditEvents && checklist.auditEvents.length > 0 ? (
                <ul className="divide-y">
                  {checklist.auditEvents.map((event) => (
                    <li key={event.id} className="py-2 text-sm first:pt-0 last:pb-0">
                      <strong>{event.action}</strong>
                      <span className="text-muted-foreground">
                        {' '}
                        by {formatName(event.user)} at{' '}
                        {new Date(event.createdAt).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No audit events recorded yet.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

export default function ChecklistDetailPage() {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Loading checklist...
        </p>
      }
    >
      <ChecklistDetail />
    </Suspense>
  );
}
