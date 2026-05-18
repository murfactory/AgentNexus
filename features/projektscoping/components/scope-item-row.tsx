'use client';
import { useTranslations } from 'next-intl';
import type { CatalogItem, ScopeItemState } from '../lib/types';
import { ScopeCommentPopover } from './scope-comment-popover';

export function ScopeItemRow({
    item,
    onPatch,
    projectRegion,
}: {
    item: CatalogItem & { state: ScopeItemState };
    onPatch: (p: Partial<Omit<ScopeItemState, 'deprecated'>>) => void;
    projectRegion: 'US' | 'DE';
}) {
    const t = useTranslations('Projektscoping.detail');
    return (
        <div className="flex items-center gap-3 py-2 text-sm">
            <span className="flex-1 text-white">
                {item.name}
                {item.state.deprecated && (
                    <span className="ml-2 text-xs text-amber-500">{t('deprecated')}</span>
                )}
                {!item.applicable_regions.includes(projectRegion) && (
                    <span className="ml-2 text-xs text-blue-400">{t('otherRegionBadge')}</span>
                )}
                {item.is_accelerator && item.monthly_price !== null && item.monthly_price > 0 && (
                    <span data-accelerator-badge className="ml-2 text-xs text-zinc-500">
                        ${item.monthly_price.toFixed(0)}/mo
                    </span>
                )}
            </span>
            <label className="flex items-center gap-1.5 text-zinc-300">
                <input
                    type="checkbox"
                    checked={item.state.in_scope}
                    onChange={e => onPatch({ in_scope: e.target.checked })}
                />{' '}
                {t('inScope')}
            </label>
            <label className="flex items-center gap-1.5 text-zinc-300">
                <input
                    type="checkbox"
                    checked={item.state.integration}
                    onChange={e => onPatch({ integration: e.target.checked })}
                />{' '}
                {t('integration')}
            </label>
            <label className="flex items-center gap-1.5 text-zinc-300">
                <input
                    type="checkbox"
                    checked={item.state.standard_workflow}
                    onChange={e => onPatch({ standard_workflow: e.target.checked })}
                />{' '}
                {t('standardWorkflow')}
            </label>
            <ScopeCommentPopover
                value={item.state.comments}
                onSave={v => onPatch({ comments: v })}
            />
        </div>
    );
}
