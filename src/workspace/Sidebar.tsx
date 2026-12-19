import React, { useEffect, useRef, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, View } from 'react-native';
import {
  type LucideIcon,
  ChevronDown,
  ChevronRight,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  MapPin,
  X,
} from 'lucide-react-native';
import { radius, spacing, typography } from '@/theme';
import { Interaction } from './Interaction';
import { logout } from './session';
import { T, grow, useSpace } from './ui';
import type { Groups, Nav } from './owner/navigation';

type ItemProps = {
  item: Nav;
  currentRef?: React.Ref<View>;
  selected?: boolean;
  compact?: boolean;
  onPress: () => void;
  group?: boolean;
};

export function NavigationItem({
  item: [name, url, Icon, key],
  currentRef,
  selected,
  compact,
  onPress,
  group,
}: ItemProps) {
  const { c, subtle, muted, small, wide } = useSpace();
  const touch = !wide || Platform.OS !== 'web';
  return (
    <Interaction
      ref={selected ? currentRef : undefined}
      href={group ? undefined : url}
      label={group ? name + ' pages' : name}
      selected={selected}
      current={selected ? (group ? 'location' : 'page') : undefined}
      onPress={onPress}
      style={{
        ...styles.row,
        ...(touch && styles.touch),
        ...(compact && styles.railItem),
        backgroundColor: selected ? c.primaryLight : c.surface,
      }}
      activeStyle={{ backgroundColor: selected ? c.primaryLight : subtle }}
    >
      {(over) => (
        <>
          {selected && <View style={[styles.marker, { backgroundColor: c.primary }]} />}
          <Icon
            size={compact ? 20 : 18}
            color={selected || over ? c.primary : muted}
            strokeWidth={selected ? 2.3 : 1.8}
          />
          <T
            bold={selected}
            color={selected ? c.primary : c.text.primary}
            size={compact ? typography.size.xs : touch ? typography.size.base : typography.size.sm}
            style={compact ? styles.caption : grow}
          >
            {name}
          </T>
          {group && (
            <View style={styles.groupArrow}>
              <ChevronRight size={12} color={muted} />
            </View>
          )}
          {!compact && !!key && !small && Platform.OS === 'web' && (
            <View style={[styles.key, { borderColor: c.border, backgroundColor: c.surface }]}>
              <T mono size={typography.size.xs} color={selected ? c.primary : muted}>
                F{key}
              </T>
            </View>
          )}
        </>
      )}
    </Interaction>
  );
}

type SidebarProps = {
  shop: string;
  subtitle: string;
  logo?: string;
  userName?: string;
  groups: Groups;
  icon: LucideIcon;
  roleLabel: string;
  choosePlace?: () => void;
  selected?: string;
  compact: boolean;
  drawer: boolean;
  homePath: string;
  toggle: () => void;
  openGroup: (title: string) => void;
  dismiss: () => void;
};

export function Sidebar({
  shop,
  subtitle,
  logo,
  userName,
  groups,
  icon: WorkspaceIcon,
  roleLabel,
  choosePlace,
  selected,
  compact,
  homePath,
  toggle,
  openGroup,
  dismiss,
  drawer,
}: SidebarProps) {
  const { c, muted, subtle, wide } = useSpace();
  const currentGroup = groups.find(([, links]) => links.some((item) => item[1] === selected))?.[0];
  // Keep the main destinations visible. Expand the section containing a deep link.
  const [folded, fold] = useState<string[]>(() => {
    const longMenu = groups.flatMap(([, links]) => links).length > 12;
    return groups
      .filter(([title], i) => i > 0 && title !== currentGroup && (title === 'Personal' || longMenu))
      .map(([title]) => title);
  });
  useEffect(() => {
    // Reveal the destination after a shortcut, search or browser history change.
    if (currentGroup)
      fold((prev) => (prev.includes(currentGroup) ? prev.filter((t) => t !== currentGroup) : prev));
  }, [selected, currentGroup]);
  const scroll = useRef<ScrollView>(null);
  const content = useRef<View>(null);
  const current = useRef<View>(null);
  const offset = useRef(0);
  const [viewport, setViewport] = useState(0);
  const hidden = !compact && !!currentGroup && folded.includes(currentGroup);
  useEffect(() => {
    if (!viewport || !content.current || hidden) return;
    current.current?.measureLayout(content.current, (_, top, _width, height) => {
      const bottom = top + height;
      if (top < offset.current || bottom > offset.current + viewport) {
        scroll.current?.scrollTo({ y: Math.max(0, top - (viewport - height) / 2), animated: false });
      }
    });
  }, [selected, compact, viewport, hidden]);
  const Toggle = drawer ? X : compact ? PanelLeftOpen : PanelLeftClose;
  const border = { borderColor: c.border };
  const touch = !wide || Platform.OS !== 'web';
  return (
    <View
      role="navigation"
      accessibilityLabel="Workspace navigation"
      style={[
        styles.sidebar,
        border,
        { backgroundColor: c.surface },
        compact && styles.rail,
        drawer && styles.drawer,
      ]}
    >
      <View style={[styles.header, border, compact && styles.railHeader]}>
        <Interaction
          label={shop + ' · Dashboard'}
          href={homePath}
          onPress={dismiss}
          style={{ ...styles.brand, ...(compact ? styles.center : grow) }}
          activeStyle={{ backgroundColor: subtle }}
        >
          {logo ? (
            <Image source={{ uri: logo }} style={styles.logo} />
          ) : (
            <View style={[styles.logo, { backgroundColor: c.primary }]}>
              <WorkspaceIcon size={20} color={c.text.inverse} />
            </View>
          )}
          {!compact && (
            <View style={grow}>
              <T bold lines={1}>
                {shop}
              </T>
              <T muted size={typography.size.xs} lines={1}>
                {subtitle}
              </T>
            </View>
          )}
        </Interaction>
        <Interaction
          label={drawer ? 'Close navigation' : compact ? 'Expand sidebar' : 'Collapse sidebar'}
          onPress={drawer ? dismiss : toggle}
          style={styles.center}
          activeStyle={{ backgroundColor: subtle }}
        >
          <Toggle size={19} color={muted} />
        </Interaction>
      </View>
      {choosePlace && (
        <View style={compact ? styles.railContent : styles.location}>
          <Interaction
            label="Choose workplace"
            onPress={choosePlace}
            style={compact ? styles.railItem : { ...styles.row, ...styles.touch }}
            activeStyle={{ backgroundColor: subtle }}
          >
            <MapPin size={18} color={muted} />
            <T
              bold
              size={compact ? typography.size.xs : typography.size.sm}
              style={compact ? styles.caption : grow}
            >
              {compact ? 'Location' : 'Choose workplace'}
            </T>
            {!compact && <ChevronDown size={15} color={muted} />}
          </Interaction>
        </View>
      )}
      <ScrollView
        ref={scroll}
        style={grow}
        onLayout={(e) => setViewport(e.nativeEvent.layout.height)}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={64}
      >
        <View ref={content} collapsable={false} style={compact ? styles.railContent : styles.content}>
          {groups.map(([title, links], index) => {
            const active = !!title && title === currentGroup;
            const closed = folded.includes(title);
            const SectionIcon = links[0][2];
            const Chevron = closed ? ChevronRight : ChevronDown;
            if (compact && title && groups.length > 1)
              return (
                <NavigationItem
                  key={title}
                  currentRef={current}
                  item={[title, '', SectionIcon]}
                  compact
                  group
                  selected={active}
                  onPress={() => openGroup(title)}
                />
              );
            return (
              <View
                key={title}
                style={[
                  styles.section,
                  !!index && styles.sectionGap,
                  compact && !!index && styles.divider,
                  border,
                ]}
              >
                {!!title && !compact && groups.length > 1 && (
                  <Interaction
                    selected={closed && active}
                    current={closed && active ? 'location' : undefined}
                    label={title}
                    expanded={!closed}
                    onPress={() => fold(closed ? folded.filter((t) => t !== title) : [...folded, title])}
                    style={{ ...styles.heading, ...(closed && styles.row), ...(touch && styles.touch) }}
                    activeStyle={{ backgroundColor: subtle }}
                  >
                    {closed && active && <View style={[styles.marker, { backgroundColor: c.primary }]} />}
                    {closed && <SectionIcon size={17} color={active ? c.primary : muted} />}
                    <T
                      bold
                      color={closed && active ? c.primary : muted}
                      size={closed ? typography.size.sm : typography.size.xs}
                      style={closed ? grow : styles.headingText}
                    >
                      {closed ? title : title.toUpperCase()}
                    </T>
                    <Chevron size={15} color={muted} />
                  </Interaction>
                )}
                {(compact || !closed) &&
                  links.map((item) => (
                    <NavigationItem
                      key={item[1]}
                      currentRef={current}
                      item={item}
                      selected={item[1] === selected}
                      compact={compact}
                      onPress={dismiss}
                    />
                  ))}
              </View>
            );
          })}
        </View>
      </ScrollView>
      <View style={[styles.footer, border, compact && styles.railFooter]}>
        {!compact && !!userName && (
          <View style={grow}>
            <T bold size={typography.size.sm} lines={1}>
              {userName}
            </T>
            <T muted size={typography.size.xs} lines={1}>
              {roleLabel}
            </T>
          </View>
        )}
        <Interaction
          label="Sign out"
          onPress={logout}
          style={compact ? styles.railItem : styles.signOut}
          activeStyle={{ backgroundColor: c.dangerLight }}
        >
          {(over) => (
            <>
              <LogOut size={17} color={over ? c.danger : muted} />
              <T bold color={over ? c.danger : muted} size={typography.size.xs}>
                Sign out
              </T>
            </>
          )}
        </Interaction>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: { width: 260, height: '100%', borderRightWidth: 1 },
  drawer: { width: '87%', maxWidth: 320 },
  rail: { width: 88 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    minHeight: 64,
    borderBottomWidth: 1,
  },
  railHeader: {
    flexDirection: 'column',
    paddingLeft: spacing.xs,
    paddingRight: spacing.xs,
    paddingTop: spacing.sm,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
    borderRadius: radius.input,
  },
  center: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.input,
  },
  logo: {
    width: 36,
    height: 36,
    borderRadius: radius.input,
    justifyContent: 'center',
    alignItems: 'center',
  },
  location: { paddingHorizontal: spacing.md, paddingTop: spacing.xs },
  content: { padding: spacing.md },
  railContent: { paddingHorizontal: spacing.xs, paddingVertical: spacing.sm, gap: spacing.xs },
  section: { gap: 2 },
  sectionGap: { marginTop: spacing.xs },
  divider: { borderTopWidth: 1, paddingTop: spacing.sm },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 32,
    paddingHorizontal: spacing.md,
    borderRadius: radius.input,
  },
  headingText: { ...grow, letterSpacing: 1 },
  row: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.input,
  },
  touch: { minHeight: 46 },
  railItem: {
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 0,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
    borderRadius: radius.input,
  },
  groupArrow: { position: 'absolute', top: spacing.md, right: spacing.sm },
  caption: { textAlign: 'center' },
  marker: { position: 'absolute', left: 0, height: 20, width: 3, borderRadius: radius.pill },
  key: { minWidth: 30, alignItems: 'center', borderWidth: 1, paddingVertical: 1, borderRadius: 6 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: 1,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
  },
  railFooter: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingLeft: spacing.xs,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
  },
  signOut: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.input,
  },
});
