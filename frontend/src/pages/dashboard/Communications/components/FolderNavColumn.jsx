import React from 'react';
import { 
  Inbox, Send, FileEdit, Archive, Trash2, Folder, 
  Settings, Plus, ChevronDown, CheckCircle2, AlertCircle, RefreshCw,
  FolderTree
} from 'lucide-react';
import { NavLink } from 'react-router-dom';

export default function FolderNavColumn({
  accounts = [],
  activeAccount,
  onSelectAccount,
  folders = [],
  activeFolder,
  onSelectFolder,
  onOpenCompose,
  isSyncing = false,
  onTriggerSync = null,
}) {
  const getFolderIcon = (folderType) => {
    switch (folderType) {
      case 'INBOX':
        return <Inbox size={16} />;
      case 'SENT':
        return <Send size={16} />;
      case 'DRAFTS':
        return <FileEdit size={16} />;
      case 'ARCHIVE':
        return <Archive size={16} />;
      case 'TRASH':
        return <Trash2 size={16} />;
      default:
        return <Folder size={16} />;
    }
  };

  const formatSyncTime = (dateStr) => {
    if (!dateStr) return 'Never';
    const d = new Date(dateStr);
    const now = new Date();
    const diffSec = Math.floor((now - d) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const standardFolderTypes = ['INBOX', 'SENT', 'DRAFTS', 'ARCHIVE', 'TRASH'];
  const standardFolders = folders.filter((f) => standardFolderTypes.includes(f.folder_type));
  const customFolders = folders.filter((f) => !standardFolderTypes.includes(f.folder_type));

  const displayFolders = standardFolders.length > 0 ? standardFolders : folders;

  return (
    <div className="comm-column comm-folder-column">
      {/* Mailbox Selector */}
      <div className="comm-account-selector-wrapper">
        <label htmlFor="mailbox-account-select" className="comm-selector-label">Mailbox</label>
        <div className="comm-account-dropdown">
          <select 
            id="mailbox-account-select"
            className="comm-account-select"
            value={activeAccount?.id || ''}
            onChange={(e) => {
              const selected = accounts.find((a) => String(a.id) === e.target.value);
              if (selected) onSelectAccount(selected);
            }}
            disabled={accounts.length === 0}
            aria-label="Select active mailbox"
          >
            {accounts.length === 0 ? (
              <option value="">No Mailbox Connected</option>
            ) : (
              accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.display_name ? `${acc.display_name} (${acc.email_address})` : acc.email_address}
                </option>
              ))
            )}
          </select>
          <ChevronDown size={14} className="comm-select-arrow" />
        </div>

        {activeAccount && (
          <div className="comm-account-meta">
            <div className="active-account-badge">
              <span className={`status-dot status-${activeAccount.status?.toLowerCase() || 'connected'}`} />
              <span className="account-type-text">
                {activeAccount.access_level === 'PRIVATE' ? 'Personal' : activeAccount.access_level === 'SHARED_TEAM' ? 'Shared Team' : 'Organization'} • {activeAccount.provider}
              </span>
            </div>

            {/* Sync Telemetry Badge & Manual Trigger */}
            <div className="comm-sync-status-row">
              <div className="sync-status-indicator">
                {isSyncing || activeAccount.status === 'SYNCING' ? (
                  <>
                    <RefreshCw size={11} className="spin-icon text-primary" />
                    <span className="text-primary font-medium">Syncing...</span>
                  </>
                ) : activeAccount.last_sync_error ? (
                  <span className="text-danger flex items-center gap-1" title={activeAccount.last_sync_error}>
                    <AlertCircle size={11} />
                    <span>Sync Error</span>
                  </span>
                ) : (
                  <>
                    <CheckCircle2 size={11} className="text-success" />
                    <span>{activeAccount.last_synced_at ? `Synced ${formatSyncTime(activeAccount.last_synced_at)}` : 'Not synced yet'}</span>
                  </>
                )}
              </div>

              {onTriggerSync && (
                <button
                  type="button"
                  className="btn-sync-trigger"
                  onClick={onTriggerSync}
                  disabled={isSyncing}
                  title="Force Delta Sync with Microsoft Outlook"
                  aria-label="Synchronize mailbox now"
                >
                  <RefreshCw size={11} className={isSyncing ? 'spin-icon' : ''} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Compose Button */}
      <div className="comm-compose-wrapper">
        <button 
          type="button" 
          className="btn-compose"
          onClick={onOpenCompose}
          aria-label="New Message"
        >
          <Plus size={16} />
          New Message
        </button>
      </div>

      {/* Standard Folder Navigation */}
      <div className="comm-folders-nav">
        <div className="comm-nav-section-title">Folders</div>
        <ul className="comm-folder-list">
          {displayFolders.map((folder) => {
            const isSelected = (activeFolder?.id === folder.id) || (!activeFolder && folder.folder_type === 'INBOX');
            return (
              <li key={folder.id || folder.folder_type}>
                <button
                  type="button"
                  className={`comm-folder-item ${isSelected ? 'active' : ''}`}
                  onClick={() => onSelectFolder(folder)}
                >
                  <span className="folder-icon">{getFolderIcon(folder.folder_type)}</span>
                  <span className="folder-name">{folder.display_name}</span>
                  {folder.unread_item_count > 0 && (
                    <span className="folder-unread-pill">{folder.unread_item_count}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {/* Custom Mailbox Folders (if any) */}
        {customFolders.length > 0 && (
          <>
            <div className="comm-nav-section-title mt-4">Custom Folders</div>
            <ul className="comm-folder-list">
              {customFolders.map((folder) => {
                const isSelected = activeFolder?.id === folder.id;
                return (
                  <li key={folder.id}>
                    <button
                      type="button"
                      className={`comm-folder-item ${isSelected ? 'active' : ''}`}
                      onClick={() => onSelectFolder(folder)}
                    >
                      <span className="folder-icon"><FolderTree size={16} /></span>
                      <span className="folder-name">{folder.display_name}</span>
                      {folder.unread_item_count > 0 && (
                        <span className="folder-unread-pill">{folder.unread_item_count}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {/* Footer / Account Settings Link */}
      <div className="comm-folder-footer">
        <NavLink to="/dashboard/communications/accounts" className="comm-settings-link">
          <Settings size={15} />
          <span>Connected Accounts</span>
        </NavLink>
      </div>
    </div>
  );
}
