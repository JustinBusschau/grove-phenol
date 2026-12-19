'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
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
import { SESSION_EXPIRED_PATH } from '../../lib/auth';
import { getErrorMessage } from '../../lib/api-error';
import { ApiError, apiRequest } from '../../lib/api-client';
import { ProcessTemplate } from '../../lib/checklists';
import { requireSession } from '../../lib/session';

type TemplateStatus = 'ACTIVE' | 'ARCHIVED';

export default function ProcessTemplatesPage() {
  const [templates, setTemplates] = useState<ProcessTemplate[]>([]);
  const [status, setStatus] = useState<TemplateStatus>('ACTIVE');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const { push } = useRouter();

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await apiRequest<ProcessTemplate[]>(
        `/process-templates?status=${status}`
      );
      setTemplates(data);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setLoadError(
        getErrorMessage(error, 'Unable to load process templates')
      );
    } finally {
      setLoading(false);
    }
  }, [push, status]);

  useEffect(() => {
    const user = requireSession(push);
    if (!user) return;
    setIsAdmin(user.role === 'ADMIN');
    fetchTemplates();
  }, [fetchTemplates, push]);

  const handleArchive = async (id: string) => {
    setActionError('');
    setActionMessage('');
    try {
      await apiRequest(`/process-templates/${encodeURIComponent(id)}/archive`, {
        method: 'PUT',
      });
      setActionMessage('Template archived.');
      await fetchTemplates();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        push(SESSION_EXPIRED_PATH);
        return;
      }
      setActionError(getErrorMessage(error, 'Unable to archive template'));
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Process templates"
        description="Versioned process definitions for infusion checklists."
        actions={
          isAdmin && (
            <Button asChild>
              <Link href="/process-templates/new">
                <Plus aria-hidden="true" />
                New process template
              </Link>
            </Button>
          )
        }
      />

      <div
        className="mb-4 flex gap-2"
        role="group"
        aria-label="Template status"
      >
        <Button
          type="button"
          size="sm"
          variant={status === 'ACTIVE' ? 'default' : 'outline'}
          aria-pressed={status === 'ACTIVE'}
          onClick={() => setStatus('ACTIVE')}
        >
          Active
        </Button>
        <Button
          type="button"
          size="sm"
          variant={status === 'ARCHIVED' ? 'default' : 'outline'}
          aria-pressed={status === 'ARCHIVED'}
          onClick={() => setStatus('ARCHIVED')}
        >
          Archived
        </Button>
      </div>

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

      {loading ? (
        <p className="text-sm text-muted-foreground">
          Loading process templates...
        </p>
      ) : templates.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {status === 'ACTIVE'
            ? 'No active process templates found.'
            : 'No archived process templates found.'}
          {isAdmin && (
            <>
              {' '}
              <Link
                href="/process-templates/new"
                className="text-primary underline-offset-4 hover:underline"
              >
                Create a process template
              </Link>
              .
            </>
          )}
        </p>
      ) : (
        <div className="space-y-4">
          {templates.map((template) => (
            <Card key={template.id}>
              <CardHeader>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <CardTitle>
                    {template.name} (v{template.version})
                  </CardTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    {status === 'ACTIVE' && isAdmin && (
                      <Button asChild variant="outline" size="sm">
                        <Link
                          href={`/process-templates/edit?template=${encodeURIComponent(
                            template.id
                          )}`}
                        >
                          Edit
                        </Link>
                      </Button>
                    )}
                    {status === 'ACTIVE' && isAdmin && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => handleArchive(template.id)}
                      >
                        Archive
                      </Button>
                    )}
                    <Badge variant="secondary">{status}</Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {template.description && (
                  <p className="text-sm text-muted-foreground">
                    {template.description}
                  </p>
                )}
                {template.medication && (
                  <p className="text-sm text-muted-foreground">
                    Medication: {template.medication.name} (
                    {template.medication.concentration}{' '}
                    {template.medication.unit})
                  </p>
                )}
                <h3 className="text-sm font-semibold">Steps</h3>
                {template.steps.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No steps defined.
                  </p>
                ) : (
                  <ol className="list-decimal space-y-2 pl-5 text-sm">
                    {[...template.steps]
                      .sort((a, b) => a.order - b.order)
                      .map((step) => {
                        const stepConsumables = [
                          ...(template.consumables ?? []),
                        ]
                          .filter((item) => item.stepOrder === step.order)
                          .sort((a, b) => a.order - b.order);
                        return (
                          <li key={step.id}>
                            <strong>{step.title}</strong>
                            {step.description && (
                              <p className="text-muted-foreground">
                                {step.description}
                              </p>
                            )}
                            {stepConsumables.length > 0 && (
                              <p className="text-muted-foreground">
                                Consumables:{' '}
                                {stepConsumables
                                  .map(
                                    (item) =>
                                      `${item.consumable.name} ×${item.quantity}`
                                  )
                                  .join(', ')}
                              </p>
                            )}
                          </li>
                        );
                      })}
                  </ol>
                )}
                {(() => {
                  const unassigned = [...(template.consumables ?? [])]
                    .filter((item) => item.stepOrder == null)
                    .sort((a, b) => a.order - b.order);
                  if (unassigned.length === 0) {
                    return null;
                  }
                  return (
                    <p className="text-sm text-muted-foreground">
                      Consumables not linked to a step:{' '}
                      {unassigned
                        .map(
                          (item) => `${item.consumable.name} ×${item.quantity}`
                        )
                        .join(', ')}
                    </p>
                  );
                })()}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
