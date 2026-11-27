import { useState, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { IdCard, Plus, UserRound, X } from 'lucide-react';
import { useWorkspaceLanyard } from '../../hooks/useWorkspaceLanyard';
import { ThemeToggle } from '../ui/ThemeToggle';
import '../../styles/workspace-profile.css';

const STRAP_BRAND = 'NEXSYRUS';

interface WorkspaceProfileCardProps {
  name?: string;
  email?: string;
  role?: string | null;
  workspace?: string;
  accountId: string;
}

function WorkspaceLanyard({ children, showDetails, onFlip }: { children: ReactNode; showDetails: boolean; onFlip: () => void }) {
  const { stageRef, canvasRef, railRef, lanyardRef, gripRef, wasDragged } = useWorkspaceLanyard(STRAP_BRAND);

  return (
    <div className="workspace-id-stage" ref={stageRef}>
      <canvas className="workspace-id-rope" ref={canvasRef} aria-hidden />
      <div className="workspace-id-rail" ref={railRef} aria-hidden />
      <div className="workspace-id-lanyard" ref={lanyardRef}>
        <div className="workspace-id-strap" aria-hidden>
          <span>{STRAP_BRAND}</span>
          <span>{STRAP_BRAND}</span>
        </div>
        <div className="workspace-id-clip" aria-hidden />
        <div className="workspace-id-badge">
          {children}
          <button
            type="button"
            className="workspace-id-grip"
            ref={gripRef}
            aria-label={showDetails ? 'Show front of account ID' : 'Show account details'}
            onClick={event => {
              if (event.detail === 0 || !wasDragged.current) onFlip();
              wasDragged.current = false;
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function WorkspaceProfileCard({ name, email, role, workspace, accountId }: WorkspaceProfileCardProps) {
  const [showDetails, setShowDetails] = useState(false);
  const displayName = name?.trim() || email?.trim();
  const initials = (name?.trim() || email?.trim() || '')
    .split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join('').toLocaleUpperCase();
  const roleLabel = role?.toLowerCase().split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  const flip = () => setShowDetails(current => !current);

  return (
    <Dialog.Root onOpenChange={open => { if (!open) setShowDetails(false); }}>
      <Dialog.Trigger asChild>
        <button type="button" className="workspace-avatar" aria-label="Open account ID">
          {initials || <UserRound size={16} aria-hidden />}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="workspace-id-overlay" />
        <Dialog.Content className="workspace-id-dialog">
          <header className="workspace-id-drawer-header">
            <div className="workspace-id-drawer-brand">
              <IdCard size={21} aria-hidden />
              <Dialog.Title>Nexsyrus ID</Dialog.Title>
            </div>
            <div className="workspace-id-header-actions">
              <ThemeToggle />
              <Dialog.Close asChild>
                <button type="button" className="workspace-id-close" aria-label="Close account ID"><X size={21} aria-hidden /></button>
              </Dialog.Close>
            </div>
          </header>
          <Dialog.Description className="sr-only">Profile and account details for the signed-in user.</Dialog.Description>
          <div className="workspace-id-drawer-body">
            <WorkspaceLanyard showDetails={showDetails} onFlip={flip}>
              <div className="workspace-id-card" data-flipped={showDetails}>
                <div className="workspace-id-face workspace-id-front" aria-hidden={showDetails}>
                  <div className="workspace-id-portrait" aria-hidden>
                    <Plus className="workspace-id-portrait-mark" size={19} />
                    {initials || <UserRound size={50} />}
                  </div>
                  <div className="workspace-id-identity">
                    {displayName && <p className="workspace-id-name">{displayName}</p>}
                    {roleLabel && <p className="workspace-id-role">{roleLabel}</p>}
                    {workspace && <p className="workspace-id-workspace">{workspace}</p>}
                  </div>
                  <p className="workspace-id-card-caption">Tap to flip</p>
                </div>
                <div className="workspace-id-face workspace-id-back" aria-hidden={!showDetails}>
                  <p className="workspace-id-details-title">Account details</p>
                  <dl className="workspace-id-fields">
                    {name && <div><dt>Name</dt><dd>{name}</dd></div>}
                    {email && <div><dt>Email</dt><dd>{email}</dd></div>}
                    {roleLabel && <div><dt>Role</dt><dd>{roleLabel}</dd></div>}
                    {workspace && <div><dt>Workspace</dt><dd>{workspace}</dd></div>}
                    <div><dt>Account ID</dt><dd className="workspace-id-number">{accountId}</dd></div>
                  </dl>
                </div>
              </div>
            </WorkspaceLanyard>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
