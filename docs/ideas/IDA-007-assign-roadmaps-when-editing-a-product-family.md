# IDA-007: Quickly assign or unassign roadmaps when editing a product family

- **Status**: Spark — raised during shared-lists slicing to make portfolio tidy-up faster for Tenant Admins
- **Audience**: Tenant Admin
- **Area**: Editor + Workflow
- **Raised**: 2026-12-18
- **Origin**: Owner slice grilling on Tenant Admin category and organisation management
- **Related**: [Tenant Admin](../backlog/personas/tenant-admin.md), `STY-134`, `STY-169`, `STY-248`
- **Promoted to**: none

## Problem

When a Tenant Admin creates a new product family or reorganises existing ones during a portfolio tidy-up, they currently have to open each affected roadmap one by one, edit its product details, save to the shared draft and publish — just to move a handful of products into or out of a family. That makes reorganising families slow and easy to leave half-finished.

## The idea

Inside the product family editing side panel, let a Tenant Admin tick or untick which roadmaps belong to that family in one place (similar to assigning roadmaps to a member in Manage member):

- Creating a new family and immediately placing existing roadmaps into it takes seconds instead of visiting every roadmap page.
- Moving roadmaps between families shows clearly which roadmaps will change and whether any are published or have draft changes before confirming.

## Conversation starters

- Because a roadmap's family is part of its versioned shared draft (unlike lead assignments), should changing membership from the family panel create a shared-draft save on each touched roadmap, and should it leave published snapshots untouched or offer to publish?
- What should happen if a selected roadmap currently has an active co-lead private edit or unpublished draft changes?
- Would the same quick-assign checklist also be useful when editing a category?
