'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from 'react';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../../lib/auth';
import { ApiError, apiRequest } from '../../../lib/api-client';

interface MedicationVariant {
  id: string;
  label: string;
  packSize: string;
  isActive: boolean;
}

interface MedicationStockVial {
  id: string;
  deliveryId: string;
  variantId: string;
  lotNumber: string;
  expiry: string;
  isAvailable: boolean;
  administeredAt?: string | null;
  variant?: { id: string; label: string; packSize: string };
  delivery?: {
    id: string;
    receivedAt: string;
    supplierReference?: string | null;
  };
}

interface MedicationStockDelivery {
  id: string;
  receivedAt: string;
  supplierReference?: string | null;
  vials: MedicationStockVial[];
}

interface Medication {
  id: string;
  name: string;
  description?: string | null;
  concentration: string;
  unit: string;
  isActive: boolean;
  variants?: MedicationVariant[];
  stockDeliveries?: MedicationStockDelivery[];
  availableVials?: MedicationStockVial[];
}

const emptyVariant = { label: '', packSize: '' };
const emptyDelivery = {
  receivedAt: '',
  supplierReference: '',
  variantId: '',
  lotNumber: '',
  expiry: '',
  quantity: '1',
};

function EditMedication() {
  const searchParams = useSearchParams();
  const medicationId = searchParams.get('medication');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [concentration, setConcentration] = useState('');
  const [unit, setUnit] = useState('');
  const [variants, setVariants] = useState<MedicationVariant[]>([]);
  const [deliveries, setDeliveries] = useState<MedicationStockDelivery[]>([]);
  const [availableVials, setAvailableVials] = useState<MedicationStockVial[]>(
    []
  );
  const [newVariant, setNewVariant] = useState(emptyVariant);
  const [editingVariantId, setEditingVariantId] = useState<string | null>(null);
  const [variantDraft, setVariantDraft] = useState(emptyVariant);
  const [savingVariant, setSavingVariant] = useState(false);
  const [newDelivery, setNewDelivery] = useState(emptyDelivery);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [variantError, setVariantError] = useState('');
  const [stockError, setStockError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const { push } = useRouter();

  const fetchMedication = useCallback(async () => {
    if (!medicationId) return;
    setLoadError('');
    try {
      const data = await apiRequest<Medication>(
        `/medications/${encodeURIComponent(medicationId)}`
      );
      setName(data.name);
      setDescription(data.description ?? '');
      setConcentration(data.concentration);
      setUnit(data.unit);
      setVariants(data.variants ?? []);
      setDeliveries(data.stockDeliveries ?? []);
      setAvailableVials(data.availableVials ?? []);
      setNewDelivery((current) => ({
        ...current,
        variantId: current.variantId || (data.variants ?? [])[0]?.id || '',
      }));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load medication'
      );
    } finally {
      setLoading(false);
    }
  }, [medicationId, push]);

  useEffect(() => {
    if (!isAuthenticated()) {
      push('/login');
      return;
    }
    const userData = getUser();
    if (!userData) {
      logout();
      push(SESSION_EXPIRED_PATH);
      return;
    }
    setIsAdmin(userData.role === 'ADMIN');
    if (!medicationId) {
      setLoadError('No medication selected.');
      setLoading(false);
      return;
    }
    fetchMedication();
  }, [fetchMedication, medicationId, push]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitError('');
    if (!medicationId) return;
    if (!name.trim() || !concentration.trim() || !unit.trim()) {
      setFormError('Name, concentration and unit are required.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/medications/${encodeURIComponent(medicationId)}`, {
        method: 'PUT',
        body: {
          name: name.trim(),
          concentration: concentration.trim(),
          unit: unit.trim(),
          description: description.trim() || undefined,
        },
      });
      push('/medications');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(
        error instanceof Error ? error.message : 'Unable to update medication'
      );
      setSubmitting(false);
    }
  };

  const handleAddVariant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVariantError('');
    if (!medicationId) return;
    if (!newVariant.label.trim() || !newVariant.packSize.trim()) {
      setVariantError('Label and pack size are required.');
      return;
    }
    try {
      await apiRequest(
        `/medications/${encodeURIComponent(medicationId)}/variants`,
        {
          method: 'POST',
          body: {
            label: newVariant.label.trim(),
            packSize: newVariant.packSize.trim(),
          },
        }
      );
      setNewVariant(emptyVariant);
      await fetchMedication();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setVariantError(
        error instanceof Error ? error.message : 'Unable to add variant'
      );
    }
  };

  const startVariantEdit = (variant: MedicationVariant) => {
    setVariantError('');
    setEditingVariantId(variant.id);
    setVariantDraft({ label: variant.label, packSize: variant.packSize });
  };

  const cancelVariantEdit = () => {
    setEditingVariantId(null);
    setVariantDraft(emptyVariant);
  };

  const handleUpdateVariant = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVariantError('');
    if (!medicationId || !editingVariantId) return;
    if (!variantDraft.label.trim() || !variantDraft.packSize.trim()) {
      setVariantError('Variant label and pack size are required.');
      return;
    }

    setSavingVariant(true);
    try {
      await apiRequest(
        `/medications/${encodeURIComponent(medicationId)}/variants/${encodeURIComponent(editingVariantId)}`,
        {
          method: 'PUT',
          body: {
            label: variantDraft.label.trim(),
            packSize: variantDraft.packSize.trim(),
          },
        }
      );
      cancelVariantEdit();
      await fetchMedication();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setVariantError(
        error instanceof Error ? error.message : 'Unable to update variant'
      );
    } finally {
      setSavingVariant(false);
    }
  };

  const handleVariantDeactivate = async (variantId: string) => {
    if (!medicationId) return;
    setVariantError('');
    if (editingVariantId === variantId) {
      cancelVariantEdit();
    }
    try {
      await apiRequest(
        `/medications/${encodeURIComponent(medicationId)}/variants/${encodeURIComponent(variantId)}`,
        { method: 'DELETE' }
      );
      await fetchMedication();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setVariantError(
        error instanceof Error ? error.message : 'Unable to deactivate variant'
      );
    }
  };

  const handleAddDelivery = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStockError('');
    if (!medicationId) return;
    const quantity = Number(newDelivery.quantity);
    if (
      !newDelivery.receivedAt ||
      !newDelivery.variantId ||
      !newDelivery.lotNumber.trim() ||
      !newDelivery.expiry.trim() ||
      !Number.isInteger(quantity) ||
      quantity < 1
    ) {
      setStockError(
        'Received date, variant, lot, expiry and a positive whole quantity are required.'
      );
      return;
    }
    try {
      await apiRequest(
        `/medications/${encodeURIComponent(medicationId)}/stock-deliveries`,
        {
          method: 'POST',
          body: {
            receivedAt: newDelivery.receivedAt,
            supplierReference:
              newDelivery.supplierReference.trim() || undefined,
            vials: [
              {
                variantId: newDelivery.variantId,
                lotNumber: newDelivery.lotNumber.trim(),
                expiry: newDelivery.expiry.trim(),
                quantity,
              },
            ],
          },
        }
      );
      setNewDelivery((current) => ({
        ...emptyDelivery,
        receivedAt: current.receivedAt,
        variantId: current.variantId,
      }));
      await fetchMedication();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setStockError(
        error instanceof Error
          ? error.message
          : 'Unable to record stock delivery'
      );
    }
  };

  const handleVialAvailability = async (
    vialId: string,
    isAvailable: boolean
  ) => {
    if (!medicationId) return;
    setStockError('');
    try {
      await apiRequest(
        `/medications/${encodeURIComponent(medicationId)}/stock-vials/${encodeURIComponent(vialId)}`,
        { method: 'PUT', body: { isAvailable } }
      );
      await fetchMedication();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setStockError(
        error instanceof Error ? error.message : 'Unable to update stock vial'
      );
    }
  };

  return (
    <div className="container">
      <div className="card mb-4">
        <div className="card-header">
          <div>
            <h1 className="card-title">Edit medication</h1>
            <p className="text-muted">
              Update medication details, pack-size variants, and physical stock
              deliveries.
            </p>
          </div>
          <Link href="/medications" className="btn btn-secondary">
            Back to medications
          </Link>
        </div>
      </div>

      <div className="card mb-4">
        {loadError && <div className="alert alert-error">{loadError}</div>}
        {loading ? (
          <div className="text-center">Loading medication...</div>
        ) : (
          <form onSubmit={handleSubmit}>
            {formError && <div className="alert alert-error">{formError}</div>}
            {submitError && (
              <div className="alert alert-error">{submitError}</div>
            )}
            <div className="form-group">
              <label className="form-label" htmlFor="name">
                Name
              </label>
              <input
                id="name"
                className="form-control"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="description">
                Description (optional)
              </label>
              <textarea
                id="description"
                className="form-control"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1000}
                rows={3}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="concentration">
                Concentration
              </label>
              <input
                id="concentration"
                className="form-control"
                value={concentration}
                onChange={(e) => setConcentration(e.target.value)}
                maxLength={120}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="unit">
                Unit
              </label>
              <input
                id="unit"
                className="form-control"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                maxLength={32}
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !medicationId}
            >
              {submitting ? 'Saving...' : 'Save changes'}
            </button>
          </form>
        )}
      </div>

      {!loading && !loadError && (
        <>
          <div className="card mb-4">
            <div className="card-header">
              <h2 className="card-title">Pack-size variants</h2>
            </div>
            <p className="text-muted">
              Variants define pack sizes only. Editing a variant corrects its
              label and pack size everywhere, including existing stock and
              deliveries. Lot, expiry and quantities are unchanged; completed
              checklist snapshots keep the values recorded at administration.
            </p>
            {variantError && (
              <div className="alert alert-error">{variantError}</div>
            )}
            {variants.length === 0 ? (
              <p className="text-muted">No active variants.</p>
            ) : (
              <ul className="checklist-list">
                {variants.map((variant) => (
                  <li key={variant.id} className="checklist-item">
                    <div>
                      <strong>{variant.label}</strong>
                      <div className="text-muted">
                        Pack size: {variant.packSize}
                      </div>
                    </div>
                    {isAdmin && (
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          aria-label={`Edit variant ${variant.label}`}
                          onClick={() => startVariantEdit(variant)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleVariantDeactivate(variant.id)}
                        >
                          Deactivate
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {editingVariantId && (
              <form onSubmit={handleUpdateVariant} className="mt-2">
                <h3>Edit variant</h3>
                <div className="form-group">
                  <label className="form-label" htmlFor="variant-label">
                    Variant label
                  </label>
                  <input
                    id="variant-label"
                    className="form-control"
                    value={variantDraft.label}
                    maxLength={120}
                    onChange={(e) =>
                      setVariantDraft({
                        ...variantDraft,
                        label: e.target.value,
                      })
                    }
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="variant-pack-size">
                    Variant pack size
                  </label>
                  <input
                    id="variant-pack-size"
                    className="form-control"
                    value={variantDraft.packSize}
                    maxLength={64}
                    onChange={(e) =>
                      setVariantDraft({
                        ...variantDraft,
                        packSize: e.target.value,
                      })
                    }
                    required
                  />
                </div>
                <div className="d-flex gap-2">
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={savingVariant}
                  >
                    {savingVariant ? 'Saving...' : 'Save variant'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={cancelVariantEdit}
                    disabled={savingVariant}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <hr />
            <h3>Add variant</h3>
            <form onSubmit={handleAddVariant}>
              <div className="d-flex gap-2" style={{ flexWrap: 'wrap' }}>
                <input
                  className="form-control"
                  placeholder="Label (e.g. 10 mL vial)"
                  value={newVariant.label}
                  onChange={(e) =>
                    setNewVariant({ ...newVariant, label: e.target.value })
                  }
                />
                <input
                  className="form-control"
                  placeholder="Pack size (e.g. 10mL)"
                  value={newVariant.packSize}
                  onChange={(e) =>
                    setNewVariant({ ...newVariant, packSize: e.target.value })
                  }
                />
              </div>
              <button type="submit" className="btn btn-primary mt-2">
                Add variant
              </button>
            </form>
          </div>

          <div className="card mb-4">
            <div className="card-header">
              <h2 className="card-title">Record stock delivery</h2>
            </div>
            <p className="text-muted">
              Record physical vials as received. Each quantity creates
              individual vial records with lot and expiry.
            </p>
            {stockError && (
              <div className="alert alert-error">{stockError}</div>
            )}
            <form onSubmit={handleAddDelivery}>
              <div className="d-flex gap-2" style={{ flexWrap: 'wrap' }}>
                <input
                  className="form-control"
                  type="date"
                  aria-label="Delivery received date"
                  value={newDelivery.receivedAt}
                  onChange={(e) =>
                    setNewDelivery({
                      ...newDelivery,
                      receivedAt: e.target.value,
                    })
                  }
                />
                <input
                  className="form-control"
                  placeholder="Supplier reference (optional)"
                  aria-label="Supplier reference"
                  value={newDelivery.supplierReference}
                  onChange={(e) =>
                    setNewDelivery({
                      ...newDelivery,
                      supplierReference: e.target.value,
                    })
                  }
                />
                <select
                  className="form-control"
                  aria-label="Delivery variant"
                  value={newDelivery.variantId}
                  onChange={(e) =>
                    setNewDelivery({
                      ...newDelivery,
                      variantId: e.target.value,
                    })
                  }
                >
                  <option value="">Select variant</option>
                  {variants.map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {variant.label} ({variant.packSize})
                    </option>
                  ))}
                </select>
                <input
                  className="form-control"
                  placeholder="Lot number"
                  aria-label="Delivery lot number"
                  value={newDelivery.lotNumber}
                  onChange={(e) =>
                    setNewDelivery({
                      ...newDelivery,
                      lotNumber: e.target.value,
                    })
                  }
                />
                <input
                  className="form-control"
                  placeholder="Expiry (MM/YYYY or YYYY-MM-DD)"
                  aria-label="Delivery expiry"
                  value={newDelivery.expiry}
                  onChange={(e) =>
                    setNewDelivery({ ...newDelivery, expiry: e.target.value })
                  }
                />
                <input
                  className="form-control"
                  type="number"
                  min={1}
                  aria-label="Delivery quantity"
                  value={newDelivery.quantity}
                  onChange={(e) =>
                    setNewDelivery({ ...newDelivery, quantity: e.target.value })
                  }
                />
              </div>
              <button type="submit" className="btn btn-primary mt-2">
                Record delivery
              </button>
            </form>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Available stock vials</h2>
            </div>
            {availableVials.length === 0 ? (
              <p className="text-muted">No available vials in stock.</p>
            ) : (
              <ul className="checklist-list">
                {availableVials.map((vial) => (
                  <li key={vial.id} className="checklist-item">
                    <div>
                      <strong>
                        {vial.variant?.label ?? vial.variantId} (
                        {vial.variant?.packSize ?? 'unknown size'})
                      </strong>
                      <div className="text-muted">
                        Lot {vial.lotNumber} | Expiry {vial.expiry}
                        {vial.delivery?.receivedAt
                          ? ` | Received ${new Date(
                              vial.delivery.receivedAt
                            ).toLocaleDateString()}`
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleVialAvailability(vial.id, false)}
                    >
                      Mark unavailable
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {deliveries.length > 0 && (
              <>
                <hr />
                <h3>Deliveries</h3>
                <ul className="checklist-list">
                  {deliveries.map((delivery) => (
                    <li key={delivery.id} className="checklist-item">
                      <div>
                        <strong>
                          Received{' '}
                          {new Date(delivery.receivedAt).toLocaleDateString()}
                        </strong>
                        <div className="text-muted">
                          {delivery.supplierReference
                            ? `Supplier ref: ${delivery.supplierReference} | `
                            : ''}
                          {delivery.vials.length} vial
                          {delivery.vials.length === 1 ? '' : 's'}
                        </div>
                        <div className="text-muted">
                          {delivery.vials
                            .map(
                              (vial) =>
                                `${vial.variant?.packSize ?? 'vial'} ${vial.lotNumber} ${vial.expiry}${vial.isAvailable ? '' : ' (unavailable)'}`
                            )
                            .join('; ')}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function EditMedicationPage() {
  return (
    <Suspense fallback={<div className="text-center">Loading...</div>}>
      <EditMedication />
    </Suspense>
  );
}
