import { Mail, Trash2, Users } from 'lucide-react';
import { adminApi } from '../lib/api';
import { formatUsd } from '../lib/usStates';
import type { AdminCustomerRecord, NewsletterSubscriberRecord } from '../types/store';

interface AdminCustomersPanelProps {
  customers: AdminCustomerRecord[];
  subscribers: NewsletterSubscriberRecord[];
  onReload: () => Promise<void>;
  onFlash: (type: 'ok' | 'error', text: string) => void;
}

export function AdminCustomersPanel({
  customers,
  subscribers,
  onReload,
  onFlash,
}: AdminCustomersPanelProps) {
  const handleDeleteSubscriber = async (sub: NewsletterSubscriberRecord) => {
    try {
      await adminApi.deleteSubscriber(sub.id);
      onFlash('ok', `Removed ${sub.email} from newsletter subscribers.`);
      await onReload();
    } catch (err) {
      onFlash('error', err instanceof Error ? err.message : 'Failed to remove subscriber.');
    }
  };

  return (
    <div className="zc-admin-two-col">
      <div className="zc-card-panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Users size={18} style={{ color: 'var(--zc-primary)' }} />
          <h2 className="zc-heading" style={{ fontSize: '1.35rem', margin: 0 }}>
            Customers ({customers.length})
          </h2>
        </div>

        {customers.length === 0 ? (
          <p style={{ color: 'var(--zc-muted)', fontSize: '0.92rem' }}>
            Customer profiles appear automatically as soon as shoppers place a US order.
          </p>
        ) : (
          <div className="zc-table-wrap">
            <table className="zc-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Orders</th>
                  <th>Paid Spend</th>
                  <th>Account</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.fullName}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--zc-muted)' }}>
                        {c.email}
                        {c.phone ? ` · ${c.phone}` : ''}
                      </div>
                    </td>
                    <td className="zc-tabular">{c.orderCount}</td>
                    <td className="zc-tabular">
                      <strong>{formatUsd(c.totalSpent)}</strong>
                    </td>
                    <td>
                      <span className={`zc-status-pill ${c.hasAccount ? 'zc-status-pill--ok' : ''}`}>
                        {c.hasAccount ? 'Registered' : 'Guest'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="zc-card-panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Mail size={18} style={{ color: 'var(--zc-primary)' }} />
          <h2 className="zc-heading" style={{ fontSize: '1.35rem', margin: 0 }}>
            Newsletter Subscribers ({subscribers.length})
          </h2>
        </div>

        {subscribers.length === 0 ? (
          <p style={{ color: 'var(--zc-muted)', fontSize: '0.92rem' }}>
            No newsletter signups recorded yet.
          </p>
        ) : (
          <div className="zc-table-wrap">
            <table className="zc-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Joined</th>
                  <th>Remove</th>
                </tr>
              </thead>
              <tbody>
                {subscribers.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.email}</strong>
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--zc-muted)' }}>
                      {new Date(s.createdAt).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="zc-icon-btn"
                        aria-label={`Remove subscriber ${s.email}`}
                        onClick={() => void handleDeleteSubscriber(s)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
