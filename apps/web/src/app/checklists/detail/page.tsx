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
  ChecklistRunStep,
  MedicationStockVial,
} from '../../../lib/checklists';

function formatName(user?: { firstName: string; lastName: string }) {
  if (!user) return 'Unknown';
  return `${user.firstName} ${user.lastName}`.trim() || 'Unknown';
}

function describeVial(vial: MedicationStockVial) {
  const label = vial.variant?.label ?? 'Stock vial';
  const size = vial.variant?.packSize ?? 'unknown size';
  return `${label} (${size}), lot ${vial.lotNumber}, expiry ${vial.expiry}, vial ${vial.id}`;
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
  const [selectedVialIds, setSelectedVialIds] = useState<string[]>([]);
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, string>>({});
  const [administering, setAdministering] = useState(false);
  const [extraChoice, setExtraChoice] = useState<'yes' | 'no' | ''>('');
  const [extraQuantities, setExtraQuantities] = useState<
    Record<string, string>
  >({});
  const [extraReason, setExtraReason] = useState('');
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
          setSelectedVialIds((current) =>
            current.filter((vialId) => vials.some((vial) => vial.id === vialId))
          );
        } catch {
          setAvailableVials([]);
          setSelectedVialIds([]);
        }
      } else {
        setAvailableVials([]);
        setSelectedVialIds([]);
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
    if (selectedVialIds.length === 0) {
      setActionError('Select at least one available vial to administer.');
      return;
    }

    setAdministering(true);
    try {
      await apiRequest(
        `/checklists/${encodeURIComponent(checklistId)}/administer`,
        {
          method: 'POST',
          body: {
            selections: selectedVialIds.map((vialId) => ({ vialId })),
          },
        }
      );
      setActionMessage('Medication administration recorded.');
      setSelectedVialIds([]);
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
    if (extraChoice === '') {
      setActionError('Record whether any extra consumables were used.');
      return;
    }

    let payload: {
      usedExtras: boolean;
      extraQuantities?: Array<{ consumableId: string; quantity: number }>;
      reason?: string;
    } = { usedExtras: false };

    if (extraChoice === 'yes') {
      const quantities = (checklist?.consumables ?? [])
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
        usedExtras: true,
        extraQuantities: quantities,
        reason: extraReason.trim(),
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
      setActionMessage('Extra consumables recorded.');
      await fetchChecklist();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to record extra consumables'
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
  const extraCheckRequired =
    runConsumables.length > 0 && !checklist?.extraConsumablesChecked;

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
                {steps.map((step) => (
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
                ))}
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
                            {selection.expiry} | Vial {selection.vialId} |
                            Delivery {selection.deliveryId} | Administered{' '}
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
                    Select the exact vial(s) for the required dose. Stock is
                    shown shortest expiry first, then newest delivery; you can
                    override the order. Each selected vial is marked unavailable
                    and recorded on this run.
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
                      <div className="step-list">
                        {availableVials.map((vial) => (
                          <div key={vial.id} className="step-item">
                            <div>
                              <strong>{describeVial(vial)}</strong>
                              <p className="text-muted mb-0">
                                {vial.delivery?.receivedAt
                                  ? `Received ${new Date(
                                      vial.delivery.receivedAt
                                    ).toLocaleDateString()}`
                                  : 'Delivery date unavailable'}
                                {vial.delivery?.supplierReference
                                  ? ` | Supplier ref ${vial.delivery.supplierReference}`
                                  : ''}
                              </p>
                            </div>
                            <div>
                              <label
                                className="form-label"
                                htmlFor={`vial-${vial.id}`}
                              >
                                <input
                                  id={`vial-${vial.id}`}
                                  aria-label={`Select vial ${vial.id}`}
                                  type="checkbox"
                                  checked={selectedVialIds.includes(vial.id)}
                                  onChange={(event) =>
                                    setSelectedVialIds((current) =>
                                      event.target.checked
                                        ? [...current, vial.id]
                                        : current.filter((id) => id !== vial.id)
                                    )
                                  }
                                  disabled={administering}
                                />{' '}
                                Select
                              </label>
                            </div>
                          </div>
                        ))}
                      </div>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={administering || selectedVialIds.length === 0}
                      >
                        {administering
                          ? 'Recording administration...'
                          : 'Record administration'}
                      </button>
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
                Planned quantities are deducted from stock when the checklist
                starts. Record any additional items used before completing the
                run.
              </p>
              <ul className="step-list">
                {runConsumables.map((item) => (
                  <li key={item.id} className="step-item">
                    <div>
                      <strong>{item.name}</strong>
                      <p className="text-muted mb-0">
                        Planned quantity: {item.plannedQuantity}
                      </p>
                      {item.extraQuantity > 0 && (
                        <p className="text-muted mb-0">
                          Extra used: {item.extraQuantity}
                        </p>
                      )}
                    </div>
                    {checklist.status === 'ACTIVE' && extraChoice === 'yes' && (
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
                          value={extraQuantities[item.consumableId] ?? ''}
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

              {checklist.extraConsumablesChecked && (
                <p className="text-muted">
                  {checklist.extraConsumablesReason
                    ? `Extra consumables recorded: ${checklist.extraConsumablesReason}`
                    : 'No extra consumables were used.'}
                </p>
              )}

              {checklist.status === 'ACTIVE' && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleRecordExtras();
                  }}
                >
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

                  {extraChoice === 'yes' && (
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

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={
                      savingExtras ||
                      extraChoice === '' ||
                      (extraChoice === 'yes' && !extraReason.trim())
                    }
                  >
                    {savingExtras
                      ? 'Recording extra consumables...'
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
