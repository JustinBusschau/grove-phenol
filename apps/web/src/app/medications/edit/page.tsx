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
  lotNumber: string;
  expiry: string;
  stockCount: number;
  isActive: boolean;
}

interface Medication {
  id: string;
  name: string;
  description?: string | null;
  concentration: string;
  unit: string;
  isActive: boolean;
  variants?: MedicationVariant[];
}

const emptyVariant = {
  label: '',
  packSize: '',
  lotNumber: '',
  expiry: '',
  stockCount: '0',
};

function EditMedication() {
  const searchParams = useSearchParams();
  const medicationId = searchParams.get('medication');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [concentration, setConcentration] = useState('');
  const [unit, setUnit] = useState('');
  const [variants, setVariants] = useState<MedicationVariant[]>([]);
  const [newVariant, setNewVariant] = useState(emptyVariant);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [variantError, setVariantError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();
  const user = getUser();
  const isAdmin = user?.role === 'ADMIN';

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
    const stockCount = Number(newVariant.stockCount);
    if (
      !newVariant.label.trim() ||
      !newVariant.packSize.trim() ||
      !newVariant.lotNumber.trim() ||
      !newVariant.expiry.trim() ||
      !Number.isInteger(stockCount) ||
      stockCount < 0
    ) {
      setVariantError(
        'All variant fields are required and stock must be a non-negative integer.'
      );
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
            lotNumber: newVariant.lotNumber.trim(),
            expiry: newVariant.expiry.trim(),
            stockCount,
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

  const handleVariantSave = async (variant: MedicationVariant) => {
    if (!medicationId) return;
    setVariantError('');
    try {
      await apiRequest(
        `/medications/${encodeURIComponent(medicationId)}/variants/${encodeURIComponent(variant.id)}`,
        {
          method: 'PUT',
          body: {
            label: variant.label,
            packSize: variant.packSize,
            lotNumber: variant.lotNumber,
            expiry: variant.expiry,
            stockCount: variant.stockCount,
          },
        }
      );
      await fetchMedication();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setVariantError(
        error instanceof Error ? error.message : 'Unable to update variant'
      );
    }
  };

  const handleVariantDeactivate = async (variantId: string) => {
    if (!medicationId) return;
    setVariantError('');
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

  const updateVariantField = (
    id: string,
    field: keyof MedicationVariant,
    value: string | number
  ) => {
    setVariants((prev) =>
      prev.map((v) => (v.id === id ? { ...v, [field]: value } : v))
    );
  };

  return (
    <div className="container">
      <div className="card mb-4">
        <div className="card-header">
          <div>
            <h1 className="card-title">Edit medication</h1>
            <p className="text-muted">
              Update medication details and manage pack-size variants/stock.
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
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Pack variants & stock</h2>
          </div>
          {variantError && (
            <div className="alert alert-error">{variantError}</div>
          )}
          {variants.length === 0 ? (
            <p className="text-muted">No active variants.</p>
          ) : (
            <ul className="checklist-list">
              {variants.map((variant) => (
                <li
                  key={variant.id}
                  className="checklist-item"
                  style={{ flexDirection: 'column', alignItems: 'stretch' }}
                >
                  <div className="d-flex gap-2" style={{ flexWrap: 'wrap' }}>
                    <input
                      className="form-control"
                      aria-label={`Label for ${variant.id}`}
                      value={variant.label}
                      onChange={(e) =>
                        updateVariantField(variant.id, 'label', e.target.value)
                      }
                    />
                    <input
                      className="form-control"
                      aria-label={`Pack size for ${variant.id}`}
                      value={variant.packSize}
                      onChange={(e) =>
                        updateVariantField(
                          variant.id,
                          'packSize',
                          e.target.value
                        )
                      }
                    />
                    <input
                      className="form-control"
                      aria-label={`Lot number for ${variant.id}`}
                      value={variant.lotNumber}
                      onChange={(e) =>
                        updateVariantField(
                          variant.id,
                          'lotNumber',
                          e.target.value
                        )
                      }
                    />
                    <input
                      className="form-control"
                      aria-label={`Expiry for ${variant.id}`}
                      value={variant.expiry}
                      onChange={(e) =>
                        updateVariantField(variant.id, 'expiry', e.target.value)
                      }
                    />
                    <input
                      className="form-control"
                      aria-label={`Stock count for ${variant.id}`}
                      type="number"
                      min={0}
                      value={variant.stockCount}
                      onChange={(e) =>
                        updateVariantField(
                          variant.id,
                          'stockCount',
                          Number(e.target.value)
                        )
                      }
                    />
                  </div>
                  <div className="d-flex gap-2 mt-2">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleVariantSave(variant)}
                    >
                      Save variant
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleVariantDeactivate(variant.id)}
                      >
                        Deactivate
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <hr />
          <h3>Add variant</h3>
          <form onSubmit={handleAddVariant}>
            <div className="d-flex gap-2" style={{ flexWrap: 'wrap' }}>
              <input
                className="form-control"
                placeholder="Label (e.g. 5 mL vial)"
                value={newVariant.label}
                onChange={(e) =>
                  setNewVariant({ ...newVariant, label: e.target.value })
                }
              />
              <input
                className="form-control"
                placeholder="Pack size (e.g. 5mL)"
                value={newVariant.packSize}
                onChange={(e) =>
                  setNewVariant({ ...newVariant, packSize: e.target.value })
                }
              />
              <input
                className="form-control"
                placeholder="Lot number"
                value={newVariant.lotNumber}
                onChange={(e) =>
                  setNewVariant({ ...newVariant, lotNumber: e.target.value })
                }
              />
              <input
                className="form-control"
                placeholder="Expiry (e.g. 2027-06-30)"
                value={newVariant.expiry}
                onChange={(e) =>
                  setNewVariant({ ...newVariant, expiry: e.target.value })
                }
              />
              <input
                className="form-control"
                placeholder="Stock count"
                type="number"
                min={0}
                value={newVariant.stockCount}
                onChange={(e) =>
                  setNewVariant({ ...newVariant, stockCount: e.target.value })
                }
              />
            </div>
            <button type="submit" className="btn btn-primary mt-2">
              Add variant
            </button>
          </form>
        </div>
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
