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
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import {
  getUser,
  isAuthenticated,
  logout,
  SESSION_EXPIRED_PATH,
} from '../../../lib/auth';
import { ApiError, apiRequest } from '../../../lib/api-client';
import {
  Consumable,
  MedicationOption,
  ProcessTemplate,
} from '../../../lib/checklists';

interface ConsumableRow {
  consumableId: string;
  quantity: string;
}

const emptyConsumable: ConsumableRow = {
  consumableId: '',
  quantity: '1',
};

interface StepRow {
  title: string;
  description: string;
  order: string;
  fields: string[];
  consumables: ConsumableRow[];
}

const emptyStep: StepRow = {
  title: '',
  description: '',
  order: '1',
  fields: [],
  consumables: [],
};

interface TemplateConsumableInput {
  consumableId: string;
  quantity: number;
  order: number;
  stepOrder?: number;
}

function ContinuousQuantityNote({ children }: { children: string }) {
  return (
    <div className="space-y-1">
      <span className="text-sm font-medium leading-none">{children} quantity</span>
      <p className="text-sm text-muted-foreground">
        Continuous supply — stock is not deducted when the checklist starts. You
        confirm at the end of treatment whether there is enough left.
      </p>
    </div>
  );
}

function EditProcessTemplate() {
  const searchParams = useSearchParams();
  const templateId = searchParams.get('template');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [medicationId, setMedicationId] = useState('');
  const [medications, setMedications] = useState<MedicationOption[]>([]);
  const [consumableOptions, setConsumableOptions] = useState<Consumable[]>([]);
  const [steps, setSteps] = useState<StepRow[]>([{ ...emptyStep }]);
  const [unassignedConsumables, setUnassignedConsumables] = useState<
    ConsumableRow[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { push } = useRouter();

  const fetchTemplate = useCallback(async () => {
    if (!templateId) return;

    setLoadError('');
    try {
      const [medicationData, consumableData, template] = await Promise.all([
        apiRequest<MedicationOption[]>('/medications'),
        apiRequest<Consumable[]>('/consumables'),
        apiRequest<ProcessTemplate>(
          `/process-templates/${encodeURIComponent(templateId)}`
        ),
      ]);
      if (!template.isActive) {
        setLoadError('Only active process template versions can be edited.');
        return;
      }

      setMedications(medicationData);
      const templateConsumables = (template.consumables ?? []).map(
        (item) => item.consumable
      );
      setConsumableOptions([
        ...consumableData,
        ...templateConsumables.filter(
          (item) =>
            !consumableData.some((option) => option.id === item.id)
        ),
      ]);
      setName(template.name);
      setDescription(template.description ?? '');
      setMedicationId(template.medication?.id ?? '');

      const sortedSteps = [...template.steps].sort(
        (a, b) => a.order - b.order
      );
      const stepOrders = new Set(sortedSteps.map((step) => step.order));
      const consumablesByStep = new Map<number, ConsumableRow[]>();
      const unassigned: ConsumableRow[] = [];

      for (const item of [...(template.consumables ?? [])].sort(
        (a, b) => a.order - b.order
      )) {
        const row: ConsumableRow = {
          consumableId: item.consumableId,
          quantity: String(item.quantity),
        };
        if (item.stepOrder != null && stepOrders.has(item.stepOrder)) {
          const current = consumablesByStep.get(item.stepOrder) ?? [];
          current.push(row);
          consumablesByStep.set(item.stepOrder, current);
        } else {
          unassigned.push(row);
        }
      }

      setSteps(
        sortedSteps.map((step) => ({
          title: step.title,
          description: step.description ?? '',
          order: String(step.order),
          fields: [...(step.fields ?? [])]
            .sort((a, b) => a.order - b.order)
            .map((field) => field.label),
          consumables: consumablesByStep.get(step.order) ?? [],
        }))
      );
      setUnassignedConsumables(unassigned);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to load process template'
      );
    } finally {
      setLoading(false);
    }
  }, [push, templateId]);

  useEffect(() => {
    if (!isAuthenticated()) {
      push('/login');
      return;
    }

    const user = getUser();
    if (!user) {
      logout();
      push(SESSION_EXPIRED_PATH);
      return;
    }
    if (user.role !== 'ADMIN') {
      setLoadError('Only administrators can edit process templates.');
      setLoading(false);
      return;
    }
    if (!templateId) {
      setLoadError('No process template was selected.');
      setLoading(false);
      return;
    }

    fetchTemplate();
  }, [fetchTemplate, push, templateId]);

  const updateStep = (index: number, patch: Partial<StepRow>) => {
    setSteps((current) =>
      current.map((step, i) => (i === index ? { ...step, ...patch } : step))
    );
  };

  const updateStepField = (
    stepIndex: number,
    fieldIndex: number,
    label: string
  ) => {
    setSteps((current) =>
      current.map((step, i) =>
        i === stepIndex
          ? {
              ...step,
              fields: step.fields.map((field, j) =>
                j === fieldIndex ? label : field
              ),
            }
          : step
      )
    );
  };

  const addStepField = (stepIndex: number) => {
    setSteps((current) =>
      current.map((step, i) =>
        i === stepIndex ? { ...step, fields: [...step.fields, ''] } : step
      )
    );
  };

  const removeStepField = (stepIndex: number, fieldIndex: number) => {
    setSteps((current) =>
      current.map((step, i) =>
        i === stepIndex
          ? {
              ...step,
              fields: step.fields.filter((_, j) => j !== fieldIndex),
            }
          : step
      )
    );
  };

  const updateStepConsumable = (
    stepIndex: number,
    consumableIndex: number,
    patch: Partial<ConsumableRow>
  ) => {
    setSteps((current) =>
      current.map((step, i) =>
        i === stepIndex
          ? {
              ...step,
              consumables: step.consumables.map((row, j) =>
                j === consumableIndex ? { ...row, ...patch } : row
              ),
            }
          : step
      )
    );
  };

  const addStepConsumable = (stepIndex: number) => {
    setSteps((current) =>
      current.map((step, i) =>
        i === stepIndex
          ? { ...step, consumables: [...step.consumables, { ...emptyConsumable }] }
          : step
      )
    );
  };

  const removeStepConsumable = (stepIndex: number, consumableIndex: number) => {
    setSteps((current) =>
      current.map((step, i) =>
        i === stepIndex
          ? {
              ...step,
              consumables: step.consumables.filter(
                (_, j) => j !== consumableIndex
              ),
            }
          : step
      )
    );
  };

  const updateUnassignedConsumable = (
    index: number,
    patch: Partial<ConsumableRow>
  ) => {
    setUnassignedConsumables((current) =>
      current.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  };

  const isContinuousConsumable = (consumableId: string) =>
    consumableOptions.some(
      (consumable) =>
        consumable.id === consumableId &&
        consumable.trackingMode === 'CONTINUOUS'
    );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitError('');

    if (!templateId) return;
    if (!name.trim()) {
      setFormError('Template name is required.');
      return;
    }
    if (steps.length === 0 || steps.some((step) => !step.title.trim())) {
      setFormError('Every step needs a title.');
      return;
    }
    if (
      steps.some(
        (step) => !Number.isInteger(Number(step.order)) || Number(step.order) < 1
      )
    ) {
      setFormError('Step order must be a whole number of 1 or more.');
      return;
    }
    if (new Set(steps.map((step) => Number(step.order))).size !== steps.length) {
      setFormError('Step order numbers must be unique.');
      return;
    }

    const orderedSteps = steps.map((step, index) => {
      const fields = step.fields
        .map((label) => label.trim())
        .filter((label) => label.length > 0);
      return {
        title: step.title.trim(),
        ...(step.description.trim()
          ? { description: step.description.trim() }
          : {}),
        order: step.order.trim() === '' ? index + 1 : Number(step.order),
        ...(fields.length > 0
          ? {
              fields: fields.map((label, fieldIndex) => ({
                label,
                order: fieldIndex + 1,
              })),
            }
          : {}),
      };
    });

    const orderedConsumables: TemplateConsumableInput[] = [];
    for (const [index, step] of steps.entries()) {
      const stepOrder =
        step.order.trim() === '' ? index + 1 : Number(step.order);
      for (const row of step.consumables) {
        const continuous = isContinuousConsumable(row.consumableId);
        const quantity = continuous ? 1 : Number(row.quantity);
        if (
          !row.consumableId ||
          (!continuous && (!Number.isInteger(quantity) || quantity < 1))
        ) {
          setFormError(
            `Each consumable on step ${index + 1} needs a selection and a whole-number quantity of 1 or more.`
          );
          return;
        }
        orderedConsumables.push({
          consumableId: row.consumableId,
          quantity,
          order: orderedConsumables.length + 1,
          stepOrder,
        });
      }
    }
    for (const row of unassignedConsumables) {
      const continuous = isContinuousConsumable(row.consumableId);
      const quantity = continuous ? 1 : Number(row.quantity);
      if (
        !row.consumableId ||
        (!continuous && (!Number.isInteger(quantity) || quantity < 1))
      ) {
        setFormError(
          'Each unassigned consumable needs a selection and a whole-number quantity of 1 or more.'
        );
        return;
      }
      orderedConsumables.push({
        consumableId: row.consumableId,
        quantity,
        order: orderedConsumables.length + 1,
      });
    }
    if (
      new Set(orderedConsumables.map((row) => row.consumableId)).size !==
      orderedConsumables.length
    ) {
      setFormError('Each consumable can only appear once across the template.');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest<ProcessTemplate>(
        `/process-templates/${encodeURIComponent(templateId)}`,
        {
          method: 'PUT',
          body: {
            name: name.trim(),
            description: description.trim() || null,
            medicationId: medicationId || null,
            ...(orderedConsumables.length > 0
              ? { consumables: orderedConsumables }
              : {}),
            steps: orderedSteps,
          },
        }
      );
      push('/process-templates');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Unable to update process template'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Edit process template"
        description="Update the ordered steps and the consumables each step expects."
        actions={
          <Button asChild variant="outline">
            <Link href="/process-templates">
              <ArrowLeft aria-hidden="true" />
              Back to templates
            </Link>
          </Button>
        }
      />

      {loadError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">
          Loading process template...
        </p>
      ) : loadError ? null : (
        <Card>
          <form onSubmit={handleSubmit} noValidate>
            <CardContent className="space-y-5 pt-4 sm:pt-6">
              <p className="text-sm text-muted-foreground">
                Saving creates a new active version and deactivates the current
                version. Existing checklist runs keep their copied steps and
                consumables.
              </p>

              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  name="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">
                  Template description (optional)
                </Label>
                <Textarea
                  id="description"
                  name="description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="medicationId">Medication (optional)</Label>
                <NativeSelect
                  id="medicationId"
                  name="medicationId"
                  value={medicationId}
                  onChange={(event) => setMedicationId(event.target.value)}
                >
                  <option value="">None</option>
                  {medications.map((medication) => (
                    <option key={medication.id} value={medication.id}>
                      {medication.name} ({medication.concentration}{' '}
                      {medication.unit})
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <fieldset className="space-y-4 rounded-lg border p-3 sm:p-4">
                <legend className="px-1 text-sm font-semibold">Steps</legend>
                <p className="text-sm text-muted-foreground">
                  Add the consumables expected at each step. Planned quantities
                  are deducted from stock when a checklist starts.
                </p>

                {steps.map((step, index) => (
                  <div
                    key={index}
                    className="space-y-4 rounded-md border bg-muted/30 p-3"
                  >
                    <h3 className="text-sm font-semibold">Step {index + 1}</h3>

                    <div className="space-y-2">
                      <Label htmlFor={`step-title-${index}`}>
                        Step {index + 1} title
                      </Label>
                      <Input
                        id={`step-title-${index}`}
                        value={step.title}
                        onChange={(event) =>
                          updateStep(index, { title: event.target.value })
                        }
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={`step-description-${index}`}>
                        Step {index + 1} description (optional)
                      </Label>
                      <Input
                        id={`step-description-${index}`}
                        value={step.description}
                        onChange={(event) =>
                          updateStep(index, {
                            description: event.target.value,
                          })
                        }
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor={`step-order-${index}`}>
                        Step {index + 1} order
                      </Label>
                      <Input
                        id={`step-order-${index}`}
                        type="number"
                        min="1"
                        value={step.order}
                        onChange={(event) =>
                          updateStep(index, { order: event.target.value })
                        }
                      />
                    </div>

                    <div className="space-y-2">
                      <span className="text-sm font-medium leading-none">
                        Step {index + 1} recordable fields
                      </span>
                      <p className="text-sm text-muted-foreground">
                        Optional text values the clinician can record for this
                        step. Leave the list empty if nothing needs recording.
                      </p>
                      {step.fields.map((fieldLabel, fieldIndex) => (
                        <div
                          key={fieldIndex}
                          className="flex items-center gap-2"
                        >
                          <Input
                            aria-label={`Step ${index + 1} recordable field ${
                              fieldIndex + 1
                            }`}
                            placeholder="e.g. Temperature"
                            value={fieldLabel}
                            maxLength={80}
                            onChange={(event) =>
                              updateStepField(
                                index,
                                fieldIndex,
                                event.target.value
                              )
                            }
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => removeStepField(index, fieldIndex)}
                          >
                            Remove field
                          </Button>
                        </div>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => addStepField(index)}
                      >
                        <Plus aria-hidden="true" />
                        Add recordable field
                      </Button>
                    </div>

                    <div className="space-y-3">
                      <span className="text-sm font-medium leading-none">
                        Step {index + 1} consumables
                      </span>
                      <p className="text-sm text-muted-foreground">
                        Optional stock items expected at this step, for example
                        a dressing towel.
                      </p>
                      {step.consumables.map((row, consumableIndex) => {
                        const continuous = isContinuousConsumable(
                          row.consumableId
                        );
                        return (
                          <div
                            key={consumableIndex}
                            className="space-y-3 rounded-md border bg-background p-3"
                          >
                            <div className="space-y-2">
                              <Label
                                htmlFor={`step-${index}-consumable-${consumableIndex}`}
                              >
                                Step {index + 1} consumable{' '}
                                {consumableIndex + 1}
                              </Label>
                              <NativeSelect
                                id={`step-${index}-consumable-${consumableIndex}`}
                                value={row.consumableId}
                                onChange={(event) =>
                                  updateStepConsumable(
                                    index,
                                    consumableIndex,
                                    {
                                      consumableId: event.target.value,
                                    }
                                  )
                                }
                              >
                                <option value="">Select a consumable</option>
                                {consumableOptions.map((consumable) => (
                                  <option
                                    key={consumable.id}
                                    value={consumable.id}
                                  >
                                    {consumable.name} (in stock:{' '}
                                    {consumable.stockCount})
                                    {consumable.isActive ? '' : ' — inactive'}
                                    {consumable.trackingMode === 'CONTINUOUS'
                                      ? ' — continuous supply'
                                      : ''}
                                  </option>
                                ))}
                              </NativeSelect>
                            </div>

                            {continuous ? (
                              <ContinuousQuantityNote>
                                {`Step ${index + 1} consumable ${consumableIndex + 1}`}
                              </ContinuousQuantityNote>
                            ) : (
                              <div className="space-y-2">
                                <Label
                                  htmlFor={`step-${index}-consumable-${consumableIndex}-quantity`}
                                >
                                  Step {index + 1} consumable{' '}
                                  {consumableIndex + 1} quantity
                                </Label>
                                <Input
                                  id={`step-${index}-consumable-${consumableIndex}-quantity`}
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={row.quantity}
                                  onChange={(event) =>
                                    updateStepConsumable(
                                      index,
                                      consumableIndex,
                                      {
                                        quantity: event.target.value,
                                      }
                                    )
                                  }
                                />
                              </div>
                            )}

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                removeStepConsumable(index, consumableIndex)
                              }
                            >
                              <Trash2 aria-hidden="true" />
                              Remove step {index + 1} consumable{' '}
                              {consumableIndex + 1}
                            </Button>
                          </div>
                        );
                      })}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => addStepConsumable(index)}
                      >
                        <Plus aria-hidden="true" />
                        Add consumable to step {index + 1}
                      </Button>
                    </div>

                    {steps.length > 1 && (
                      <>
                        <Separator />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setSteps((current) =>
                              current.filter((_, i) => i !== index)
                            )
                          }
                        >
                          <Trash2 aria-hidden="true" />
                          Remove step {index + 1}
                        </Button>
                      </>
                    )}
                  </div>
                ))}

                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setSteps((current) => [
                      ...current,
                      { ...emptyStep, order: String(current.length + 1) },
                    ])
                  }
                >
                  <Plus aria-hidden="true" />
                  Add step
                </Button>
              </fieldset>

              {unassignedConsumables.length > 0 && (
                <fieldset className="space-y-4 rounded-lg border p-3 sm:p-4">
                  <legend className="px-1 text-sm font-semibold">
                    Consumables not linked to a step
                  </legend>
                  <p className="text-sm text-muted-foreground">
                    These consumables were saved before consumables could be
                    tied to a step. Assign them to a step above or remove them.
                    They remain valid if saved unassigned.
                  </p>
                  {unassignedConsumables.map((row, index) => {
                    const continuous = isContinuousConsumable(row.consumableId);
                    return (
                      <div
                        key={index}
                        className="space-y-3 rounded-md border bg-background p-3"
                      >
                        <div className="space-y-2">
                          <Label htmlFor={`unassigned-consumable-${index}`}>
                            Unassigned consumable {index + 1}
                          </Label>
                          <NativeSelect
                            id={`unassigned-consumable-${index}`}
                            value={row.consumableId}
                            onChange={(event) =>
                              updateUnassignedConsumable(index, {
                                consumableId: event.target.value,
                              })
                            }
                          >
                            <option value="">Select a consumable</option>
                            {consumableOptions.map((consumable) => (
                              <option key={consumable.id} value={consumable.id}>
                                {consumable.name} (in stock:{' '}
                                {consumable.stockCount})
                                {consumable.isActive ? '' : ' — inactive'}
                                {consumable.trackingMode === 'CONTINUOUS'
                                  ? ' — continuous supply'
                                  : ''}
                              </option>
                            ))}
                          </NativeSelect>
                        </div>
                        {continuous ? (
                          <ContinuousQuantityNote>
                            {`Unassigned consumable ${index + 1}`}
                          </ContinuousQuantityNote>
                        ) : (
                          <div className="space-y-2">
                            <Label
                              htmlFor={`unassigned-consumable-${index}-quantity`}
                            >
                              Unassigned consumable {index + 1} quantity
                            </Label>
                            <Input
                              id={`unassigned-consumable-${index}-quantity`}
                              type="number"
                              min="1"
                              step="1"
                              value={row.quantity}
                              onChange={(event) =>
                                updateUnassignedConsumable(index, {
                                  quantity: event.target.value,
                                })
                              }
                            />
                          </div>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setUnassignedConsumables((current) =>
                              current.filter((_, i) => i !== index)
                            )
                          }
                        >
                          <Trash2 aria-hidden="true" />
                          Remove unassigned consumable {index + 1}
                        </Button>
                      </div>
                    );
                  })}
                </fieldset>
              )}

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
            </CardContent>
            {!loadError && (
              <CardFooter>
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Saving...' : 'Save New Version'}
                </Button>
              </CardFooter>
            )}
          </form>
        </Card>
      )}
    </div>
  );
}

export default function EditProcessTemplatePage() {
  return (
    <Suspense
      fallback={
        <p className="py-10 text-center text-sm text-muted-foreground">
          Loading...
        </p>
      }
    >
      <EditProcessTemplate />
    </Suspense>
  );
}
