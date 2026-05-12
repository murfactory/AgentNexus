"""Extract scope catalog from RSM Excel and emit JSON.

Usage: python scripts/extract-scope-catalog.py [path/to/excel] > catalog.json

If no path is given, defaults to the original RSM-US file location.
"""
import json
import re
import sys
import openpyxl

DEFAULT_PATH = r'C:/Users/40559/Downloads/Scope & Estimate - v20.xlsm'

GROUP_NAMES = {
    'Dynamics 365 Business Central': None,
    'Order to Cash': 'order-to-cash',
    'Procure To Pay': 'procure-to-pay',
    'Receive To Ship': 'receive-to-ship',
    'Plan To Produce': 'plan-to-produce',
    'Record To Report': 'record-to-report',
    'Cash And Bank': 'cash-and-bank',
    'Fixed Assets': 'fixed-assets',
    'Project Accounting (Jobs)': 'project-accounting',
    'Human Resources': 'human-resources',
    'Service Management': 'service-management',
    'Administration': 'administration',
    'Enhanced Functionality (RSM Accelerators)': 'rsm-accelerators',
    'D365 – Customer Engagement': 'd365-ce',
    'D365 – Human Resources': 'd365-hr',
    'Third Party Solutions': 'third-party',
    'Item Management': None,
    'Warehouse Management': None,
}


def slugify(s: str) -> str:
    s = str(s).lower().strip()
    s = re.sub(r'[^a-z0-9]+', '-', s).strip('-')
    return s


def extract(path: str) -> dict:
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb['Scope Sheet']
    rows = list(ws.iter_rows(values_only=True))
    groups_dict: dict = {}
    current_group = None
    for row in rows[15:]:
        name_cell = row[1] if len(row) > 1 else None
        in_scope = row[2] if len(row) > 2 else None
        section_name = row[7] if len(row) > 7 else None
        multiplier = row[8] if len(row) > 8 else None
        comments = row[6] if len(row) > 6 else None
        if not name_cell:
            continue
        name_str = str(name_cell).strip().replace('​', '')
        if name_str in GROUP_NAMES:
            if GROUP_NAMES[name_str] is not None:
                current_group = GROUP_NAMES[name_str]
                if current_group not in groups_dict:
                    groups_dict[current_group] = {'name': name_str, 'sections': {}}
            continue
        if multiplier is None or not isinstance(multiplier, (int, float)) or section_name is None:
            continue
        if current_group is None:
            continue
        section_str = str(section_name).strip()
        section_code = slugify(section_str)
        item_code = slugify(name_str)
        if not item_code or not section_code:
            continue
        g = groups_dict[current_group]
        if section_code not in g['sections']:
            g['sections'][section_code] = {'name': section_str, 'default_multiplier': 1, 'items': []}
        default_in_scope = str(in_scope or '').strip().upper() == 'X'
        item = {
            'code': item_code,
            'name': name_str,
            'multiplier': float(multiplier),
            'default_in_scope': default_in_scope,
        }
        if comments:
            c = str(comments).strip()
            if c and c != 'ISV Needed':
                item['description'] = c
        g['sections'][section_code]['items'].append(item)
    out_groups = []
    for gc, g in groups_dict.items():
        g_obj = {'code': gc, 'name': g['name'], 'sections': []}
        for sc, s in g['sections'].items():
            g_obj['sections'].append({
                'code': sc,
                'name': s['name'],
                'default_multiplier': s['default_multiplier'],
                'items': s['items'],
            })
        out_groups.append(g_obj)
    return {'region': 'US', 'groups': out_groups}


if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PATH
    sys.stdout.reconfigure(encoding='utf-8')
    print(json.dumps(extract(path), indent=2, ensure_ascii=False))
