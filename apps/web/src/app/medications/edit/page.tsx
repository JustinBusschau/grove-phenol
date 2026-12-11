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
import { ArrowLeft } from 'lucide-react';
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
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { SESSION_EXPIRED_PATH } from '../../../lib/auth';
import { getErrorMessage } from '../../../lib/api-error';
import { ApiError, apiRequest } from '../../../lib/api-client';
import { requireSession } from '../../../lib/session';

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
  const [stockReason, setStockReason] = useState('');
  const [vialError, setVialError] = useState('');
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
      setLoadError(getErrorMessage(error, 'Unable to load medication'));
    } finally {
      setLoading(false);
    }
  }, [medicationId, push]);

  useEffect(() => {
    const userData = requireSession(push);
    if (!userData) return;
    setIsAdmin(userData.role === 'ADMIN');
    if (userData.role !== 'ADMIN') {
      setLoadError('Only administrators can edit medications.');
      setLoading(false);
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
      setSubmitError(getErrorMessage(error, 'Unable to update medication'));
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
      setVariantError(getErrorMessage(error, 'Unable to add variant'));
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
      setVariantError(getErrorMessage(error, 'Unable to update variant'));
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
        getErrorMessage(error, 'Unable to deactivate variant')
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
        getErrorMessage(error, 'Unable to record stock delivery')
      );
    }
  };

  const handleVialAvailability = async (
    vialId: string,
    isAvailable: boolean
  ) => {
    if (!medicationId) return;
    const reason = stockReason.trim();
    if (!reason) {
      setVialError('A reason is required to correct stock.');
      return;
    }
    setVialError('');
    try {
      await apiRequest(
        `/medications/${encodeURIComponent(medicationId)}/stock-vials/${encodeURIComponent(vialId)}`,
        { method: 'PUT', body: { isAvailable, reason } }
      );
      setStockReason('');
      await fetchMedication();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setVialError(getErrorMessage(error, 'Unable to update stock vial'));
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Edit medication"
        description="Update medication details, pack-size variants, and physical stock deliveries."
        actions={
          <Button asChild variant="outline">
            <Link href="/medications">
              <ArrowLeft aria-hidden="true" />
              Back to medications
            </Link>
          </Button>
        }
      />

      {loadError ? (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : (
        <Card className="mb-4">
        <CardContent className="pt-4 sm:pt-6">
          {loading ? (
            <p className="text-center text-sm text-muted-foreground">
              Loading medication...
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {formError && (
                <Alert variant="destructive">
                  <AlertDescription>{formError}</AlertDescription>
                </Alert>
              )}
              {submitError && (
                <Alert variant="destructive">
                  <AlertDescription>{submitError}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={120}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description (optional)</Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={1000}
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="concentration">Concentration</Label>
                <Input
                  id="concentration"
                  value={concentration}
                  onChange={(e) => setConcentration(e.target.value)}
                  maxLength={120}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="unit">Unit</Label>
                <Input
                  id="unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  maxLength={32}
                  required
                />
              </div>

              <Button
                type="submit"
                disabled={submitting || !medicationId}
              >
                {submitting ? 'Saving...' : 'Save changes'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
      )}

      {!loading && !loadError && (
        <>
          <Card className="mb-4">
            <CardHeader>
              <CardTitle>Pack-size variants</CardTitle>
              <p className="text-sm text-muted-foreground">
                Variants define pack sizes only. Editing a variant corrects its
                label and pack size everywhere, including existing stock and
                deliveries. Lot, expiry and quantities are unchanged, and
                completed checklist snapshots keep the values recorded at
                administration.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              {variantError && (
                <Alert variant="destructive">
                  <AlertDescription>{variantError}</AlertDescription>
                </Alert>
              )}

              {variants.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No active variants.
                </p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {variants.map((variant) => (
                    <li
                      key={variant.id}
                      className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{variant.label}</p>
                        <p className="text-sm text-muted-foreground">
                          Pack size: {variant.packSize}
                        </p>
                      </div>
                      {isAdmin && (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            aria-label={`Edit variant ${variant.label}`}
                            onClick={() => startVariantEdit(variant)}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() => handleVariantDeactivate(variant.id)}
                          >
                            Deactivate
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {editingVariantId && (
                <form
                  onSubmit={handleUpdateVariant}
                  className="space-y-3 rounded-md border bg-muted/40 p-3"
                >
                  <h3 className="text-sm font-semibold">Edit variant</h3>
                  <div className="space-y-2">
                    <Label htmlFor="variant-label">Variant label</Label>
                    <Input
                      id="variant-label"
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
                  <div className="space-y-2">
                    <Label htmlFor="variant-pack-size">
                      Variant pack size
                    </Label>
                    <Input
                      id="variant-pack-size"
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
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={savingVariant}
                    >
                      {savingVariant ? 'Saving...' : 'Save variant'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={cancelVariantEdit}
                      disabled={savingVariant}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}

              <Separator />

              <form onSubmit={handleAddVariant} className="space-y-3">
                <h3 className="text-sm font-semibold">Add variant</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    placeholder="Label (e.g. 10 mL vial)"
                    value={newVariant.label}
                    onChange={(e) =>
                      setNewVariant({ ...newVariant, label: e.target.value })
                    }
                  />
                  <Input
                    placeholder="Pack size (e.g. 10mL)"
                    value={newVariant.packSize}
                    onChange={(e) =>
                      setNewVariant({ ...newVariant, packSize: e.target.value })
                    }
                  />
                </div>
                <Button type="submit">Add variant</Button>
              </form>
            </CardContent>
          </Card>

          <Card className="mb-4">
            <CardHeader>
              <CardTitle>Record stock delivery</CardTitle>
              <p className="text-sm text-muted-foreground">
                Record physical vials as received. Each quantity creates
                individual vial records with lot and expiry.
              </p>
            </CardHeader>
            <CardContent>
              {stockError && (
                <Alert variant="destructive" className="mb-4">
                  <AlertDescription>{stockError}</AlertDescription>
                </Alert>
              )}
              <form onSubmit={handleAddDelivery} className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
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
                  <Input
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
                  <NativeSelect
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
                  </NativeSelect>
                  <Input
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
                  <Input
                    placeholder="Expiry (MM/YYYY or YYYY-MM-DD)"
                    aria-label="Delivery expiry"
                    value={newDelivery.expiry}
                    onChange={(e) =>
                      setNewDelivery({ ...newDelivery, expiry: e.target.value })
                    }
                  />
                  <Input
                    type="number"
                    min={1}
                    aria-label="Delivery quantity"
                    value={newDelivery.quantity}
                    onChange={(e) =>
                      setNewDelivery({
                        ...newDelivery,
                        quantity: e.target.value,
                      })
                    }
                  />
                </div>
                <Button type="submit">Record delivery</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Available stock vials</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {vialError && (
                <Alert variant="destructive">
                  <AlertDescription>{vialError}</AlertDescription>
                </Alert>
              )}
              {availableVials.length > 0 && (
                <div className="grid gap-1.5">
                  <Label htmlFor="stock-vial-reason">
                    Reason for stock correction
                  </Label>
                  <Input
                    id="stock-vial-reason"
                    type="text"
                    placeholder="For example, damaged vial"
                    value={stockReason}
                    onChange={(e) => setStockReason(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Record an operational reason, not patient details.
                  </p>
                </div>
              )}
              {availableVials.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No available vials in stock.
                </p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {availableVials.map((vial) => (
                    <li
                      key={vial.id}
                      className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">
                          {vial.variant?.label ?? vial.variantId} (
                          {vial.variant?.packSize ?? 'unknown size'})
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Lot {vial.lotNumber} | Expiry {vial.expiry}
                          {vial.delivery?.receivedAt
                            ? ` | Received ${new Date(
                                vial.delivery.receivedAt
                              ).toLocaleDateString()}`
                            : ''}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleVialAvailability(vial.id, false)}
                      >
                        Mark unavailable
                      </Button>
                    </li>
                  ))}
                </ul>
              )}

              {deliveries.length > 0 && (
                <>
                  <Separator />
                  <h3 className="text-sm font-semibold">Deliveries</h3>
                  <ul className="divide-y rounded-md border">
                    {deliveries.map((delivery) => (
                      <li key={delivery.id} className="space-y-1 px-3 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold">
                            Received{' '}
                            {new Date(
                              delivery.receivedAt
                            ).toLocaleDateString()}
                          </p>
                          <Badge variant="secondary">
                            {delivery.vials.length} vial
                            {delivery.vials.length === 1 ? '' : 's'}
                          </Badge>
                        </div>
                        {delivery.supplierReference && (
                          <p className="text-sm text-muted-foreground">
                            Supplier ref: {delivery.supplierReference}
                          </p>
                        )}
                        <p className="text-sm text-muted-foreground">
                          {delivery.vials
                            .map(
                              (vial) =>
                                `${vial.variant?.packSize ?? 'vial'} ${vial.lotNumber} ${vial.expiry}${vial.isAvailable ? '' : ' (unavailable)'}`
                            )
                            .join(', ')}
                        </p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

export default function EditMedicationPage() {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Loading...
        </p>
      }
    >
      <EditMedication />
    </Suspense>
  );
}
