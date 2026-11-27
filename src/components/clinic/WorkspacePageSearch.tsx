import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, Search, type LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import '../../styles/workspace-search.css';

type SearchPage = { name: string; path: string; icon: LucideIcon };

const SEARCH_ALIASES: Record<string, string> = {
  '/billing': 'sales invoices pos',
  '/customers': 'patients',
  '/inventory': 'stock medicines batches',
};

export function WorkspacePageSearch({ pages }: { pages: SearchPage[] }) {
  const navigate = useNavigate();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const search = query.trim().toLowerCase();
  const terms = search.split(/\s+/);
  const results = search ? pages.filter(page => {
    const description = `${page.name} ${page.path} ${SEARCH_ALIASES[page.path] ?? ''}`.toLowerCase();
    return terms.every(term => description.includes(term));
  }).sort((first, second) =>
    Number(second.name.toLowerCase().startsWith(search)) - Number(first.name.toLowerCase().startsWith(search))
  ).slice(0, 8) : [];
  const expanded = open && Boolean(search);
  const activeId = expanded && results[active] ? `${listId}-${active}` : undefined;

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  const selectPage = (path: string) => {
    setOpen(false);
    setQuery('');
    setActive(-1);
    void navigate(path);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!results.length) return;
      event.preventDefault();
      setOpen(true);
      setActive(current => {
        if (current < 0) return event.key === 'ArrowDown' ? 0 : results.length - 1;
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        return (current + direction + results.length) % results.length;
      });
    }
    if (event.key === 'Enter' && expanded && results.length) {
      event.preventDefault();
      selectPage((results[active] ?? results[0]).path);
    }
  };

  return (
    <div className="workspace-page-search" role="search" aria-label="Workspace page search">
      <div className="workspace-page-search-field">
        <Search size={18} aria-hidden />
        <input
          type="text"
          role="combobox"
          aria-label="Search workspace pages"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={activeId}
          autoComplete="off"
          placeholder="Search workspace pages"
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            setOpen(false);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      {expanded && (
        <div className="workspace-page-search-results">
          <ul id={listId} role="listbox" aria-label="Matching pages">
            {results.map(({ name, path, icon: Icon }, index) => (
              <li
                key={path}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={active === index}
                onMouseDown={event => event.preventDefault()}
                onClick={() => selectPage(path)}
              >
                <Icon size={17} aria-hidden />
                <span>{name}</span>
                <ArrowUpRight size={14} aria-hidden />
              </li>
            ))}
          </ul>
          {!results.length && <p role="status">No matching pages</p>}
        </div>
      )}
    </div>
  );
}
