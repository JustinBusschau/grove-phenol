'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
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
        setActionError('A reason is required when extra consumables were used.');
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
    <div className="container">
      <div className="checklist-header">
        <h1>Checklist Details</h1>
        <Link href="/checklists" className="btn btn-secondary">
          Back to List
        </Link>
      </div>

      {!checklistId && (
        <div className="alert alert-warning">
          No checklist was selected. Choose one from the checklist list.
        </div>
      )}

      {loadError && <div className="alert alert-error">{loadError}</div>}
      {actionError && <div className="alert alert-error">{actionError}</div>}
      {actionMessage && (
        <div className="alert alert-success">{actionMessage}</div>
      )}

      {loading && checklistId && (
        <div className="text-center">Loading checklist details...</div>
      )}

      {checklist && (
        <>
          <section className="card">
            <div className="detail-header">
              <h2 className="card-title">{checklist.patient.displayLabel}</h2>
              <span className="badge">{checklist.status}</span>
            </div>
            <dl className="detail-grid">
              <dt>Patient reference</dt>
              <dd>{checklist.patient.reference}</dd>
              <dt>Process template</dt>
              <dd>
                {checklist.template.name} (v{checklist.template.version})
              </dd>
              <dt>Clinician</dt>
              <dd>{formatName(checklist.clinician)}</dd>
              <dt>Created</dt>
              <dd>{new Date(checklist.createdAt).toLocaleString()}</dd>
              {checklist.startedAt && (
                <>
                  <dt>Started</dt>
                  <dd>{new Date(checklist.startedAt).toLocaleString()}</dd>
                </>
              )}
              {checklist.completedAt && (
                <>
                  <dt>Completed</dt>
                  <dd>{new Date(checklist.completedAt).toLocaleString()}</dd>
                </>
              )}
            </dl>
            {checklist.notes && <p className="text-muted">{checklist.notes}</p>}

            <div className="action-row">
              {checklist.status === 'DRAFT' && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => runAction('/start', 'Checklist started.')}
                >
                  Start Checklist
                </button>
              )}
              {checklist.status === 'ACTIVE' && (
                <div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!allStepsComplete || extraCheckRequired}
                    onClick={() =>
                      runAction('/complete', 'Checklist completed.')
                    }
                  >
                    Complete Checklist
                  </button>
                  {extraCheckRequired && (
                    <p className="text-muted mb-0">
                      Record whether any extra consumables were used before
                      completing.
                    </p>
                  )}
                </div>
              )}
              {(checklist.status === 'DRAFT' ||
                checklist.status === 'ACTIVE') && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => runAction('/cancel', 'Checklist cancelled.')}
                >
                  Cancel Checklist
                </button>
              )}
            </div>
          </section>

          <section className="card">
            <h3 className="card-title">Checklist Steps</h3>
            {steps.length === 0 ? (
              <p className="text-muted">
                No steps are available for this checklist.
              </p>
            ) : (
              <ol className="step-list">
                {steps.map((step) => {
                  const stepConsumables = runConsumables.filter(
                    (item) => item.stepOrder === step.order
                  );
                  return (
                  <li key={step.id} className="step-item">
                    <div>
                      <strong>{step.title}</strong>
                      <p className="text-muted mb-0">
                        {step.isCompleted ? 'Complete' : 'Not complete'}
                      </p>
                      {step.description && (
                        <p className="text-muted mb-0">{step.description}</p>
                      )}
                      {step.notes && (
                        <p className="text-muted mb-0">{step.notes}</p>
                      )}
                      {step.fields && step.fields.length > 0 && (
                        <div className="step-fields">
                          {step.fields.map((field) =>
                            step.isCompleted ? (
                              <p key={field.id} className="text-muted mb-0">
                                <strong>{field.label}:</strong>{' '}
                                {field.value || 'Not recorded'}
                              </p>
                            ) : checklist.status === 'ACTIVE' ? (
                              <div key={field.id} className="form-group">
                                <label
                                  className="form-label"
                                  htmlFor={`step-field-${field.id}`}
                                >
                                  {field.label}
                                </label>
                                <input
                                  id={`step-field-${field.id}`}
                                  className="form-input"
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
                        <div className="step-consumables">
                          <p className="text-muted mb-0">
                            <strong>Consumables</strong>
                          </p>
                          <ul className="step-consumable-list">
                            {stepConsumables.map((item) => (
                              <li key={item.id}>
                                {item.name}
                                {item.trackingMode === 'CONTINUOUS'
                                  ? ' (continuous supply)'
                                  : ` × ${item.plannedQuantity}`}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                    {checklist.status === 'ACTIVE' && !step.isCompleted && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() =>
                          runAction(
                            `/steps/${encodeURIComponent(step.id)}/complete`,
                            'Step completed.',
                            completeStepBody(step)
                          )
                        }
                      >
                        Complete Step
                      </button>
                    )}
                  </li>
                  );
                })}
              </ol>
            )}
          </section>

          {checklist.template.medication && (
            <section className="card">
              <h3 className="card-title">Medication Administration</h3>
              <p className="text-muted">
                {checklist.template.medication.name} (
                {checklist.template.medication.concentration}{' '}
                {checklist.template.medication.unit})
              </p>

              {checklist.vialSelections &&
                checklist.vialSelections.length > 0 && (
                  <div className="mb-3">
                    <h4>Recorded administrations</h4>
                    <ul className="audit-list">
                      {checklist.vialSelections.map((selection) => (
                        <li key={selection.id}>
                          <strong>
                            {selection.label} ({selection.packSize})
                          </strong>
                          <div className="text-muted">
                            Lot {selection.lotNumber} | Expiry{' '}
                            {selection.expiry} | Administered{' '}
                            {new Date(
                              selection.administeredAt
                            ).toLocaleString()}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              {checklist.status === 'ACTIVE' ? (
                <div>
                  <p className="text-muted">
                    Choose the lot number and pack size to use. Each row records
                    one unit, so use &ldquo;Add another medication&rdquo; when
                    more than one unit is needed. The oldest expiry is listed
                    first.
                  </p>
                  {availableVials.length === 0 ? (
                    <p className="text-muted">
                      No available vials are in stock for this medication.
                    </p>
                  ) : (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleAdminister();
                      }}
                    >
                      {medicationRows.map((key, index) => (
                        <div className="form-group" key={index}>
                          <label
                            className="form-label"
                            htmlFor={`medication-row-${index}`}
                          >
                            Medication {index + 1}
                          </label>
                          <div
                            style={{
                              display: 'flex',
                              gap: 'var(--spacing-sm)',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                            }}
                          >
                            <select
                              id={`medication-row-${index}`}
                              className="form-input"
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
                              <option value="">Select lot and pack size</option>
                              {vialGroups.map((group) => (
                                <option key={group.key} value={group.key}>
                                  {group.label} ({group.packSize}) — lot{' '}
                                  {group.lotNumber}, expiry {group.expiry} (
                                  {group.vialIds.length} available)
                                </option>
                              ))}
                            </select>
                            {medicationRows.length > 1 && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  setMedicationRows((current) =>
                                    current.filter((_, i) => i !== index)
                                  )
                                }
                                disabled={administering}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                      <div
                        style={{
                          display: 'flex',
                          gap: 'var(--spacing-sm)',
                          flexWrap: 'wrap',
                        }}
                      >
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() =>
                            setMedicationRows((current) => [...current, ''])
                          }
                          disabled={administering}
                        >
                          Add another medication
                        </button>
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={
                            administering ||
                            medicationRows.every((key) => key === '')
                          }
                        >
                          {administering
                            ? 'Recording administration...'
                            : 'Record administration'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                <p className="text-muted">
                  Medication can be administered when the checklist is active.
                </p>
              )}
            </section>
          )}

          {runConsumables.length > 0 && (
            <section className="card">
              <h3 className="card-title">Consumables</h3>
              <p className="text-muted">
                Discrete items are deducted when the checklist starts. Continuous
                supplies (cream/tape) are checked at the end of treatment.
              </p>
              {consumableGroups.map((group) => (
                <div key={group.key} className="consumable-group">
                  <h4 className="consumable-group-title">{group.label}</h4>
                  <ul className="step-list">
                    {group.items.map((item) => (
                      <li key={item.id} className="step-item">
                        <div>
                          <strong>{item.name}</strong>
                          {item.trackingMode === 'CONTINUOUS' ? (
                            <>
                              <p className="text-muted mb-0">
                                Continuous supply
                                {item.consumable
                                  ? ` — ${item.consumable.stockCount} on hand${
                                      item.consumable.isInUse
                                        ? ' (1 currently in use)'
                                        : ''
                                    }`
                                  : ''}
                              </p>
                              {item.enoughForAnotherTreatment === true && (
                                <p className="text-muted mb-0">
                                  Enough for another treatment: Yes
                                </p>
                              )}
                              {item.enoughForAnotherTreatment === false && (
                                <p className="text-muted mb-0">
                                  Enough for another treatment: No
                                  {item.unitConsumed
                                    ? ' (in-use unit marked depleted)'
                                    : ''}
                                </p>
                              )}
                            </>
                          ) : (
                            <>
                              <p className="text-muted mb-0">
                                Planned quantity: {item.plannedQuantity}
                              </p>
                              {item.extraQuantity > 0 && (
                                <p className="text-muted mb-0">
                                  Extra used: {item.extraQuantity}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                        {checklist.status === 'ACTIVE' &&
                          item.trackingMode !== 'CONTINUOUS' &&
                          extraChoice === 'yes' && (
                            <div className="form-group">
                              <label
                                className="form-label"
                                htmlFor={`extra-quantity-${item.id}`}
                              >
                                Extra {item.name} used
                              </label>
                              <input
                                id={`extra-quantity-${item.id}`}
                                className="form-input"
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
                <p className="text-muted">
                  {checklist.extraConsumablesReason
                    ? `Extra consumables recorded: ${checklist.extraConsumablesReason}`
                    : discreteItems.length > 0
                      ? 'No extra discrete consumables were used.'
                      : 'End-of-treatment consumables check recorded.'}
                </p>
              )}

              {checklist.status === 'ACTIVE' && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleRecordExtras();
                  }}
                >
                  {discreteItems.length > 0 && (
                    <fieldset className="step-fieldset">
                      <legend>Were any additional consumables used?</legend>
                      <div className="extra-choice">
                        <label className="form-label">
                          <input
                            type="radio"
                            name="extra-consumables-choice"
                            value="no"
                            checked={extraChoice === 'no'}
                            onChange={() => setExtraChoice('no')}
                            disabled={savingExtras}
                          />{' '}
                          No
                        </label>
                        <label className="form-label">
                          <input
                            type="radio"
                            name="extra-consumables-choice"
                            value="yes"
                            checked={extraChoice === 'yes'}
                            onChange={() => setExtraChoice('yes')}
                            disabled={savingExtras}
                          />{' '}
                          Yes
                        </label>
                      </div>
                    </fieldset>
                  )}

                  {discreteItems.length > 0 && extraChoice === 'yes' && (
                    <div className="form-group">
                      <label className="form-label" htmlFor="extra-reason">
                        Reason for the extra consumables
                      </label>
                      <textarea
                        id="extra-reason"
                        className="form-input"
                        value={extraReason}
                        maxLength={500}
                        rows={3}
                        placeholder="e.g. Dropped needle while preparing syringe"
                        onChange={(event) => setExtraReason(event.target.value)}
                        disabled={savingExtras}
                      />
                    </div>
                  )}

                  {continuousItems.length > 0 && (
                    <fieldset className="step-fieldset">
                      <legend>Continuous supplies</legend>
                      <p className="text-muted">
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
                          <div key={item.id} className="form-group">
                            <p className="form-label mb-0">
                              {context}
                              {`Is there enough ${item.name} for another treatment?`}
                            </p>
                            <div className="extra-choice">
                              <label className="form-label">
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
                                />{' '}
                                Yes
                              </label>
                              <label className="form-label">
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
                                />{' '}
                                No
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </fieldset>
                  )}

                  <button
                    type="submit"
                    className="btn btn-primary"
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
                  </button>
                </form>
              )}
            </section>
          )}

          <section className="card">
            <h3 className="card-title">Audit Events</h3>
            {checklist.auditEvents && checklist.auditEvents.length > 0 ? (
              <ul className="audit-list">
                {checklist.auditEvents.map((event) => (
                  <li key={event.id}>
                    <strong>{event.action}</strong>
                    <span className="text-muted">
                      {' '}
                      by {formatName(event.user)} at{' '}
                      {new Date(event.createdAt).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No audit events recorded yet.</p>
            )}
          </section>
        </>
      )}

      <style jsx>{`
        .checklist-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: var(--spacing-lg);
        }

        .detail-header,
        .action-row,
        .step-item {
          display: flex;
          align-items: center;
          gap: var(--spacing-sm);
        }

        .detail-header,
        .action-row {
          justify-content: space-between;
          margin-bottom: var(--spacing-md);
        }

        .detail-grid {
          display: grid;
          grid-template-columns: max-content 1fr;
          gap: var(--spacing-sm) var(--spacing-md);
          margin: 0 0 var(--spacing-md);
        }

        .detail-grid dt {
          font-weight: 600;
        }

        .detail-grid dd {
          margin: 0;
        }

        .badge {
          background-color: var(--color-info);
          color: white;
          padding: var(--spacing-xs) var(--spacing-sm);
          border-radius: var(--border-radius);
          font-size: 0.875rem;
        }

        .step-list,
        .audit-list {
          list-style: none;
          margin: 0;
          padding: 0;
        }

        .step-item,
        .audit-list li {
          padding: var(--spacing-md) 0;
          border-top: 1px solid var(--color-border);
        }

        .step-item {
          justify-content: space-between;
        }

        .step-fields {
          margin-top: var(--spacing-sm);
        }

        .step-consumables,
        .consumable-group {
          margin-top: var(--spacing-sm);
        }

        .step-consumable-list {
          list-style: disc;
          margin: var(--spacing-xs) 0 0;
          padding-left: var(--spacing-lg);
        }

        .consumable-group + .consumable-group {
          margin-top: var(--spacing-md);
        }

        .consumable-group-title {
          font-size: 0.95rem;
          margin: var(--spacing-sm) 0 0;
        }

        .step-fieldset {
          border: 1px solid var(--color-border);
          border-radius: var(--border-radius);
          margin: var(--spacing-md) 0;
          padding: var(--spacing-md);
        }

        .extra-choice {
          display: flex;
          gap: var(--spacing-md);
        }

        .extra-choice .form-label {
          margin-bottom: 0;
        }

        @media (max-width: 768px) {
          .checklist-header,
          .detail-header,
          .action-row,
          .step-item,
          .detail-grid {
            flex-direction: column;
            align-items: flex-start;
          }

          .detail-grid {
            display: block;
          }
        }
      `}</style>
    </div>
  );
}

export default function ChecklistDetailPage() {
  return (
    <Suspense
      fallback={<div className="text-center">Loading checklist...</div>}
    >
      <ChecklistDetail />
    </Suspense>
  );
}
