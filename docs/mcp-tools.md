# MCP Tools — Human Reference

Auto-generated. Do not edit. Re-run `npm run mcp:generate-docs`.

Total tools: **39**

| Tool | Class | Tile | REST | Destructive |
|---|---|---|---|---|
| `list_customers` | read | `knowledge` | `GET /api/public/v1/knowledge/customers` |  |
| `get_customer_profile` | read | `knowledge` | `GET /api/public/v1/knowledge/customers/{slug}/profile` |  |
| `search` | read | `knowledge` | `POST /api/public/v1/knowledge/search` |  |
| `get_source` | read | `knowledge` | `GET /api/public/v1/knowledge/customers/{slug}/sources/{source}` |  |
| `ask` | read | `knowledge` | `POST /api/public/v1/knowledge/customers/{slug}/ask` |  |
| `find_symbol` | read | `knowledge` | `GET /api/public/v1/knowledge/customers/{slug}/symbols/{name}` |  |
| `list_files` | read | `knowledge` | `GET /api/public/v1/knowledge/customers/{slug}/files` |  |
| `read_file` | read | `knowledge` | `GET /api/public/v1/knowledge/customers/{slug}/source-file` |  |
| `search_code` | read | `knowledge` | `POST /api/public/v1/knowledge/customers/{slug}/search-code` |  |
| `find_references` | read | `knowledge` | `GET /api/public/v1/knowledge/customers/{slug}/references/{name}` |  |
| `workspace_list_todos` | read | `workspace` | `GET /api/public/v1/workspace/todos` |  |
| `workspace_create_todo` | write | `workspace` | `POST /api/public/v1/workspace/todos` |  |
| `workspace_update_todo` | write | `workspace` | `PATCH /api/public/v1/workspace/todos/{todoId}` |  |
| `workspace_list_notes` | read | `workspace` | `GET /api/public/v1/workspace/notes` |  |
| `workspace_create_note` | write | `workspace` | `POST /api/public/v1/workspace/notes` |  |
| `workspace_list_projects` | read | `workspace` | `GET /api/public/v1/workspace/projects` |  |
| `workspace_get_time_summary` | read | `workspace` | `POST /api/public/v1/workspace/time/summary` |  |
| `workspace_log_time` | write | `workspace` | `POST /api/public/v1/workspace/time/entries` |  |
| `devops_list_my_work_items` | read | `devops` | `GET /api/public/v1/devops/work-items` |  |
| `devops_get_work_item` | read | `devops` | `GET /api/public/v1/devops/work-items/{id}` |  |
| `devops_create_work_item` | write | `devops` | `POST /api/public/v1/devops/work-items` |  |
| `devops_update_work_item` | write | `devops` | `PATCH /api/public/v1/devops/work-items/{id}` |  |
| `devops_list_queries` | read | `devops` | `GET /api/public/v1/devops/queries` |  |
| `devops_clone_work_item` | write | `devops` | `POST /api/public/v1/devops/work-items/{id}/clone` |  |
| `resource_planner_list_customers_for_user` | read | `resource-planner` | `GET /api/public/v1/resource-planner/customers` |  |
| `resource_planner_get_week` | read | `resource-planner` | `GET /api/public/v1/resource-planner/weeks/{week}` |  |
| `resource_planner_allocate` | write | `resource-planner` | `POST /api/public/v1/resource-planner/allocations` |  |
| `resource_planner_update_allocation` | write | `resource-planner` | `PATCH /api/public/v1/resource-planner/allocations/{allocationId}` |  |
| `resource_planner_delete_allocation` | write | `resource-planner` | `DELETE /api/public/v1/resource-planner/allocations/{allocationId}` | YES |
| `projektplaner_list_projects` | read | `projektplaner` | `GET /api/public/v1/projektplaner/projects` |  |
| `projektplaner_get_status` | read | `projektplaner` | `GET /api/public/v1/projektplaner/projects/{id}/status` |  |
| `projektplaner_list_phases` | read | `projektplaner` | `GET /api/public/v1/projektplaner/projects/{id}/phases` |  |
| `projektplaner_list_risks_decisions` | read | `projektplaner` | `GET /api/public/v1/projektplaner/projects/{id}/risks-decisions` |  |
| `projektplaner_create_snapshot` | write | `projektplaner` | `POST /api/public/v1/projektplaner/snapshots` |  |
| `projektplaner_export_ppt` | write | `projektplaner` | `POST /api/public/v1/projektplaner/exports/ppt` |  |
| `mcp_get_job` | read | `*` | `GET /api/public/v1/jobs/{jobId}` |  |
| `diagram_generator_create` | write | `diagram-generator` | `POST /api/public/v1/diagram-generator/diagrams` |  |
| `diagram_generator_list_recent` | read | `diagram-generator` | `GET /api/public/v1/diagram-generator/diagrams` |  |
| `diagram_generator_export_png` | write | `diagram-generator` | `POST /api/public/v1/diagram-generator/diagrams/png` |  |

## Feature Summary

| Feature | Tools |
|---|---|
| Knowledge Base | 10 |
| Workspace | 8 |
| DevOps | 6 |
| Resource Planner | 5 |
| Projektplaner | 6 |
| Diagram Generator | 3 |
| Generic | 1 |