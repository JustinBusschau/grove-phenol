import { Request } from 'express';
import { buildAuditContext } from './audit-context';

function requestWith(values: {
  ip?: string;
  userAgent?: string;
  forwardedFor?: string;
  cloudflareIp?: string;
}): Request {
  return {
    ip: values.ip,
    headers: {
      ...(values.userAgent === undefined
        ? {}
        : { 'user-agent': values.userAgent }),
      ...(values.forwardedFor === undefined
        ? {}
        : { 'x-forwarded-for': values.forwardedFor }),
      ...(values.cloudflareIp === undefined
        ? {}
        : { 'cf-connecting-ip': values.cloudflareIp }),
    },
  } as unknown as Request;
}

describe('buildAuditContext', () => {
  it('uses the Express-resolved client IP and records the user agent', () => {
    const context = buildAuditContext(
      requestWith({
        ip: '198.51.100.20',
        userAgent: 'Phenol web/1.0',
      })
    );

    expect(context).toEqual({
      ipAddress: '198.51.100.20',
      userAgent: 'Phenol web/1.0',
    });
  });

  it('ignores a client-supplied X-Forwarded-For value', () => {
    const context = buildAuditContext(
      requestWith({
        ip: '198.51.100.20',
        forwardedFor: '203.0.113.5',
        userAgent: 'test',
      })
    );

    expect(context.ipAddress).toBe('198.51.100.20');
  });

  it('ignores a client-supplied CF-Connecting-IP value', () => {
    const context = buildAuditContext(
      requestWith({
        ip: '198.51.100.20',
        cloudflareIp: '203.0.113.9',
        userAgent: 'test',
      })
    );

    expect(context.ipAddress).toBe('198.51.100.20');
  });

  it('uses unknown when Express has no valid client IP', () => {
    const context = buildAuditContext(
      requestWith({ ip: 'not-an-ip', userAgent: 'test' })
    );

    expect(context.ipAddress).toBe('unknown');
  });

  it('sanitises and caps the user agent', () => {
    const context = buildAuditContext(
      requestWith({
        ip: '198.51.100.20',
        userAgent: `bad\u0001agent${'x'.repeat(400)}`,
      })
    );

    expect(context.userAgent).toHaveLength(300);
    expect(context.userAgent).not.toContain('\u0001');
    expect(context.userAgent.startsWith('badagent')).toBe(true);
  });

  it('uses unknown when no user agent is supplied', () => {
    const context = buildAuditContext(requestWith({ ip: '198.51.100.20' }));

    expect(context.userAgent).toBe('unknown');
  });
});
