import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';

import type { RootState } from '../../state/store';
import { AppSettingsService } from '../../services/appSettingsService';
import { ShopProfileService } from '../../services/shopProfileService';
import { BackupService } from '../../utils/backupService';
import { useUpiId } from '../../hooks/useUpiId';
import { useShopDisplayName } from '../../hooks/useShopDisplayName';
import { buildUpiPaymentUri } from '../../lib/upiPaymentUri';

import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { QRCodeSVG } from 'qrcode.react';
import { PAYMENT_COPY, SETTINGS_SCREEN_COPY } from '../../config/appContent';

const UPI_PATTERN = /^[^\s@]+@[^\s@]+$/;

export const SettingsScreen: React.FC = () => {
    const { session } = useSelector((s: RootState) => s.auth);
    const { upiId, saveUpiId } = useUpiId();
    const shopName = useShopDisplayName();
    const [upiDraft, setUpiDraft] = useState('');
    const [upiFieldError, setUpiFieldError] = useState<string | null>(null);

    const [allowExpiredSale, setAllowExpiredSale] = useState(false);
    const [alertExpiryDays, setAlertExpiryDays] = useState('30');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [backupFeedback, setBackupFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const restoreInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                const value = await AppSettingsService.getBoolean('allow_expired_sale', false);
                const expDays = await AppSettingsService.getString('alert_expiry_days', '30');
                if (!mounted) return;
                setAllowExpiredSale(value);
                setAlertExpiryDays(expDays);
            } catch (e: any) {
                if (!mounted) return;
                setError(e?.message || 'Failed to load settings');
            }
        })();
        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        setUpiDraft(upiId);
    }, [upiId]);

    const validateUpiFormat = (raw: string): string | null => {
        const t = raw.trim();
        if (!t) return 'Enter a UPI ID';
        if (!UPI_PATTERN.test(t)) return 'Use a valid UPI ID format (something@something)';
        return null;
    };

    const saveUpiSettings = async () => {
        setError(null);
        setStatus(null);
        const err = validateUpiFormat(upiDraft);
        if (err) {
            setUpiFieldError(err);
            return;
        }
        setUpiFieldError(null);
        const next = upiDraft.trim();
        setIsLoading(true);
        try {
            await saveUpiId(next);
            setStatus('UPI ID saved');
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to save UPI ID');
        } finally {
            setIsLoading(false);
        }
    };

    const sessionModeLabel = useMemo(() => {
        if (!session) return 'UNKNOWN';
        return session.is_offline_session ? 'OFFLINE' : 'ONLINE';
    }, [session]);

    const saveExpiryAlertDays = async () => {
        setError(null);
        setStatus(null);
        const n = Number(alertExpiryDays);
        if (!Number.isFinite(n) || n < 1 || n > 365) {
            setError('Expiry alert days must be 1–365');
            return;
        }
        setIsLoading(true);
        try {
            await AppSettingsService.setString('alert_expiry_days', String(Math.floor(n)), 'ALERTS');
            setStatus('Alert threshold saved');
        } catch (e: any) {
            setError(e?.message || 'Failed to save');
        } finally {
            setIsLoading(false);
        }
    };

    const toggleAllowExpiredSale = async () => {
        setError(null);
        setStatus(null);
        const next = !allowExpiredSale;
        setAllowExpiredSale(next);

        setIsLoading(true);
        try {
            await AppSettingsService.setBoolean('allow_expired_sale', next, 'SALES');
            setStatus('Saved');
        } catch (e: any) {
            setAllowExpiredSale(!next);
            setError(e?.message || 'Failed to save');
        } finally {
            setIsLoading(false);
        }
    };

    const exportBackup = async () => {
        setBackupFeedback(null);
        setIsLoading(true);
        try {
            const blob = await BackupService.exportData();
            BackupService.downloadBackup(blob);
            setBackupFeedback({ type: 'success', message: 'Backup exported' });
        } catch (e: unknown) {
            setBackupFeedback({ type: 'error', message: e instanceof Error ? e.message : 'Export failed' });
        } finally {
            setIsLoading(false);
        }
    };

    const requestRestore = () => {
        setBackupFeedback(null);
        restoreInputRef.current?.click();
    };

    const onRestoreFileSelected = async (file: File | null) => {
        if (!file) return;

        const ok = window.confirm('Restore will overwrite local data and reload the app. Continue?');
        if (!ok) return;

        setIsLoading(true);
        try {
            await BackupService.restoreData(file);
        } catch (e: unknown) {
            setBackupFeedback({ type: 'error', message: e instanceof Error ? e.message : 'Restore failed' });
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="w-full min-w-0 max-w-7xl mx-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-8 space-y-5 sm:space-y-6 animate-slideIn box-border">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4 min-w-0">
                <div className="min-w-0">
                    <h1 className="text-xl sm:text-2xl font-black text-foreground-strong tracking-tight break-words">
                        {SETTINGS_SCREEN_COPY.title}
                    </h1>
                    <p className="text-sm text-muted mt-1 max-w-prose">{SETTINGS_SCREEN_COPY.subtitle}</p>
                </div>
                <Badge variant={session?.is_offline_session ? 'warning' : 'success'} className="shrink-0 self-start sm:self-auto">
                    {sessionModeLabel}
                </Badge>
            </div>

            {(error || status) && (
                <div
                    className={`rounded-lg border px-4 py-3 text-sm font-semibold ${
                        error ? 'bg-danger/10 border-danger/30 text-danger' : 'bg-success/10 border-success/30 text-success'
                    }`}
                >
                    {error ?? status}
                </div>
            )}

            <div className="grid grid-cols-1 min-w-0 xl:grid-cols-2 gap-4 auto-rows-min items-start xl:items-stretch">
                <Card className="p-4 min-w-0">
                    <MedicalProfileCard />
                </Card>

                <Card className="p-4 sm:p-6 grid gap-4 min-w-0">
                    <section className="grid gap-4" aria-labelledby="settings-sales-rules">
                        <div className="flex items-center justify-between gap-2">
                            <h2 id="settings-sales-rules" className="text-sm font-bold text-muted uppercase tracking-wider">Sales rules</h2>
                            <span className="text-xs font-semibold text-primary">Live</span>
                        </div>
                        <div className="rounded-lg border border-border p-4 flex items-center justify-between gap-3 sm:gap-4">
                            <div className="min-w-0">
                                <p className="text-xs font-bold text-muted uppercase tracking-wider">Allow expired sale</p>
                                <p className="text-xs text-muted mt-1">Controls FEFO allocation behavior.</p>
                            </div>
                            <Button
                                role="switch"
                                aria-checked={allowExpiredSale}
                                aria-label="Allow expired sale"
                                variant={allowExpiredSale ? 'danger' : 'secondary'}
                                onClick={toggleAllowExpiredSale}
                                disabled={isLoading}
                            >
                                <span className={`relative inline-flex h-5 w-9 rounded-full ${allowExpiredSale ? 'bg-white/25' : 'bg-border'}`} aria-hidden>
                                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${allowExpiredSale ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                                </span>
                            </Button>
                        </div>
                    </section>

                    <section className="grid gap-4 border-t border-border pt-4" aria-labelledby="settings-stock-alerts">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                            <h2 id="settings-stock-alerts" className="text-sm font-bold text-muted uppercase tracking-wider">Stock alerts</h2>
                            <span className="text-xs font-semibold text-primary">IndexedDB</span>
                        </div>
                        <div className="rounded-lg border border-border p-4 space-y-3">
                            <p className="text-xs font-bold text-muted uppercase tracking-wider">Expiry warning window (days)</p>
                            <p className="text-xs text-muted leading-relaxed">
                                Batches expiring within this window count toward header badges and startup alert.
                            </p>
                            <div className="flex flex-wrap gap-2 items-end">
                                <Input
                                    label="Days (1–365)"
                                    value={alertExpiryDays}
                                    onChange={e => setAlertExpiryDays(e.target.value)}
                                    containerClassName="min-w-[8rem] flex-1"
                                />
                                <Button variant="primary" onClick={() => void saveExpiryAlertDays()} disabled={isLoading} className="shrink-0">
                                    Save
                                </Button>
                            </div>
                        </div>
                    </section>
                </Card>

                <Card className="p-4 flex flex-col gap-2 min-w-0 self-start">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                        <h2 className="text-sm font-bold text-muted uppercase tracking-wider">Payment settings</h2>
                        <span className="text-xs font-semibold text-primary">UPI</span>
                    </div>
                    <div className="flex flex-col items-center gap-1.5 text-center">
                        <p className="text-xs font-bold text-muted uppercase tracking-wider">Live preview</p>
                        {UPI_PATTERN.test(upiDraft.trim()) ? (
                            <>
                                <div className="bg-white p-2 rounded-lg border border-border">
                                    <QRCodeSVG
                                        value={buildUpiPaymentUri({
                                            vpa: upiDraft.trim(),
                                            payeeName: shopName,
                                            amount: 1,
                                        })}
                                        size={120}
                                        title="Sample UPI payment QR code"
                                    />
                                </div>
                                <span className="text-[10px] font-bold text-muted">{PAYMENT_COPY.upiQrPreviewNote}</span>
                            </>
                        ) : (
                            <p className="text-sm text-muted">Enter a valid UPI ID to preview QR</p>
                        )}
                    </div>
                    <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
                        <Input
                            label="UPI ID"
                            placeholder="pharmacy@upi or 9876543210@paytm"
                            value={upiDraft}
                            onChange={e => {
                                setUpiDraft(e.target.value);
                                setUpiFieldError(validateUpiFormat(e.target.value));
                            }}
                            error={upiFieldError || undefined}
                            containerClassName="min-w-[12rem] flex-1"
                        />
                        <Button variant="primary" onClick={saveUpiSettings} disabled={isLoading}>
                            Save UPI ID
                        </Button>
                    </div>
                </Card>

                <div className="grid min-w-0 gap-4 self-start">
                    <Card className="p-4 flex flex-col gap-3 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-sm font-bold text-muted uppercase tracking-wider">Backup</h2>
                            <Badge variant="warning">Manual</Badge>
                        </div>
                        <div className="rounded-lg border border-border p-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-1 sm:gap-4">
                            <p className="text-xs text-muted leading-relaxed">
                                Export creates a JSON backup. Restore overwrites local data and reloads.
                            </p>
                            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                                <Button variant="primary" onClick={exportBackup} isLoading={isLoading}>
                                    Export
                                </Button>
                                <Button variant="danger" className="bg-[crimson] text-white" onClick={requestRestore} disabled={isLoading}>
                                    Restore
                                </Button>
                                <input
                                    ref={restoreInputRef}
                                    type="file"
                                    accept="application/json,.json"
                                    className="hidden"
                                    onChange={e => onRestoreFileSelected(e.target.files?.[0] ?? null)}
                                />
                            </div>
                            {backupFeedback && (
                                <p
                                    role={backupFeedback.type === 'error' ? 'alert' : 'status'}
                                    className={`col-span-full text-xs font-semibold ${backupFeedback.type === 'error' ? 'text-danger' : 'text-success'}`}
                                >
                                    {backupFeedback.message}
                                </p>
                            )}
                        </div>
                    </Card>

                    <Card className="p-4 flex flex-col gap-2 min-w-0 border-dashed opacity-95">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                            <h2 className="text-sm font-bold text-muted uppercase tracking-wider">Cloud backup</h2>
                            <Badge variant="warning">Coming soon</Badge>
                        </div>
                        <p className="text-xs text-muted leading-relaxed">
                            Encrypted cloud sync for multi-terminal shops will appear here. Local JSON export remains the supported backup today.
                        </p>
                    </Card>
                </div>
            </div>
        </div>
    );
};

// Sub-component for Medical Profile to keep main component clean
const MedicalProfileCard = () => {
    const [profile, setProfile] = useState<any>(null); // Use ShopProfile type
    const [isEditingPhone, setIsEditingPhone] = useState(false);
    const [phoneDraft, setPhoneDraft] = useState('');
    const [loading, setLoading] = useState(false);
    const logoInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setLoading(true);
        // Try local first, then sync from online in the background
        ShopProfileService.getShopProfileLocal()
            .then(p => {
                setProfile(p);
                setPhoneDraft(p.phone_number);
            })
            .catch(() => {
                // No local data — proceed to sync
            })
            .finally(() => {
                // Always attempt online sync to keep data fresh
                ShopProfileService.syncShopProfile()
                    .then(p => {
                        setProfile(p);
                        setPhoneDraft(p.phone_number || '');
                    })
                    .catch(err => console.error("[MedicalProfileCard] Sync failed:", err))
                    .finally(() => setLoading(false));
            });
    }, []);

    const handleSavePhone = async () => {
        setLoading(true);
        try {
            await ShopProfileService.updatePhoneNumber(phoneDraft);
            const updated = await ShopProfileService.getShopProfileLocal();
            setProfile(updated);
            setIsEditingPhone(false);
        } catch (err) {
            alert("Failed to save phone number");
        } finally {
            setLoading(false);
        }
    };

    const handleLogoSelect = async (file: File | null) => {
        if (!file) return;

        // Limit size to 2MB
        if (file.size > 2 * 1024 * 1024) {
            alert('Logo too large. Max 2MB allowed.');
            return;
        }

        setLoading(true);
        try {
            const reader = new FileReader();
            reader.onload = async (e) => {
                const base64 = e.target?.result as string;
                if (base64) {
                    await ShopProfileService.updateLogo(base64);
                    const updated = await ShopProfileService.getShopProfileLocal();
                    setProfile(updated);
                }
            };
            reader.readAsDataURL(file);
        } catch (err) {
            console.error("Logo upload failed", err);
            alert("Failed to update logo");
        } finally {
            setLoading(false);
        }
    };

    if (!profile) {
        return (
            <div className="flex flex-col gap-3 text-muted">
                <p className="text-sm text-foreground">No profile data found locally.</p>
                <button
                    type="button"
                    onClick={() => {
                        setLoading(true);
                        ShopProfileService.syncShopProfile()
                            .then(p => setProfile(p))
                            .catch(err => alert("Sync Failed: " + err.message))
                            .finally(() => setLoading(false));
                    }}
                    disabled={loading}
                    className="text-sm font-semibold text-accent-primary hover:underline w-fit"
                >
                    {loading ? 'Syncing…' : 'Sync from online'}
                </button>
            </div>
        );
    }

    const locality = [profile.city, profile.state].filter(Boolean).join(', ');
    const postalLine = [locality, profile.pincode].filter(Boolean).join(' - ');
    const address = [profile.address_line_1, profile.address_line_2, postalLine].filter(Boolean).join('\n');

    return (
        <div className="flex flex-col gap-4 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
                <div
                    className="relative size-12 shrink-0 rounded-full border-2 border-border bg-bg-primary overflow-hidden group cursor-pointer"
                    onClick={() => logoInputRef.current?.click()}
                >
                    {profile.logo_url ? (
                        <img src={profile.logo_url} alt="Logo" className="w-full h-full object-contain" />
                    ) : (
                        <div className="w-full h-full flex items-center justify-center text-xl">🏥</div>
                    )}
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <span className="text-[8px] font-black uppercase text-white tracking-widest text-center px-1">Change Logo</span>
                    </div>
                </div>
                <input
                    ref={logoInputRef}
                    type="file"
                    className="hidden"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleLogoSelect(e.target.files?.[0] || null)}
                />

                <div className="min-w-0 flex-1">
                    <p className="text-base font-black text-foreground-strong tracking-tight break-words">{profile.medical_name}</p>
                    <p className="text-xs text-muted mt-1">
                        {profile.verified ? 'Verified business' : 'Unverified'}
                    </p>
                </div>
            </div>

            <div className="p-3 rounded-lg border border-border">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <div id="medical-profile-phone-label" className="text-[10px] font-bold text-muted uppercase">Customer Support Phone</div>
                    {!isEditingPhone ? (
                        <button
                            type="button"
                            onClick={() => setIsEditingPhone(true)}
                            className="text-[10px] font-black text-primary uppercase hover:underline"
                        >
                            Edit
                        </button>
                    ) : (
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={handleSavePhone}
                                disabled={loading}
                                className="text-[10px] font-black text-success uppercase hover:underline"
                            >
                                Save
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsEditingPhone(false)}
                                className="text-[10px] font-black text-muted uppercase hover:underline"
                            >
                                Cancel
                            </button>
                        </div>
                    )}
                </div>

                {isEditingPhone ? (
                    <input
                        type="tel"
                        aria-labelledby="medical-profile-phone-label"
                        className="w-full min-w-0 max-w-full bg-bg-surface border border-border rounded-md px-2 py-1.5 font-mono font-bold text-sm sm:text-base"
                        value={phoneDraft}
                        onChange={e => setPhoneDraft(e.target.value)}
                    />
                ) : (
                    <div className="font-mono text-base sm:text-lg font-black text-foreground-strong tracking-wide break-all">
                        {profile.phone_number}
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                {/* LEGAL (LOCKED) */}
                <div className="space-y-3">
                    <h4 className="text-xs font-bold text-muted uppercase tracking-wider border-b border-border pb-2">Legal identity (locked)</h4>

                    <div>
                        <div className="text-[10px] font-bold text-muted uppercase">Owner / License Holder</div>
                        <div className="font-bold text-foreground">{profile.owner_name}</div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-w-0">
                        <div>
                            <div className="text-[10px] font-bold text-muted uppercase">GST Number</div>
                            <div className="font-mono text-sm font-bold text-foreground break-all">{profile.gst_number}</div>
                        </div>
                        <div>
                            <div className="text-[10px] font-bold text-muted uppercase">Drug License</div>
                            <div className="font-mono text-sm font-bold text-foreground break-all">{profile.drug_license_number}</div>
                        </div>
                    </div>
                </div>

                {/* ADDRESS */}
                <div className="space-y-3">
                    <h4 className="text-xs font-bold text-muted uppercase tracking-wider border-b border-border pb-2">Location</h4>

                    <div>
                        <div className="text-[10px] font-bold text-muted uppercase">Registered Address</div>
                        <div className="font-medium text-foreground text-sm opacity-80 break-words whitespace-pre-line">
                            {address || '—'}
                        </div>
                    </div>

                </div>
            </div>
        </div>
    );
};
