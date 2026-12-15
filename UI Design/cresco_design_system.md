---
name: "Cresco Seller Ledger"
description: "Calm, high-clarity financial and inventory workspace for Indian Meesho sellers, built on deep ocean blue and crisp neutral surfaces."
---

## Overview

Cresco Seller Ledger is designed for daily e-commerce operations on both mobile phones and desktop computers. The interface feels like a trustworthy digital munim: calm, structured, and immediately scannable so sellers can record a purchase, log an order, check break-even pricing, and prepare quarterly CA reports without clutter.

The visual style is **Corporate / Modern** with tonal surface layering, crisp 1px borders, tabular financial figures, and zero decorative noise.

## Colors

Deep ocean blue (`#004369` / `#005B8D`) anchors primary actions and active navigation. Neutral lavender-slate surfaces (`#FAF8FF` to `#FFFFFF`) separate cards from the page canvas without heavy shadows. Semantic status colors (`success`, `warning`, `error`) are reserved strictly for stock alerts, profit/loss indicators, and validation states.

```yaml
colors:
  success: "#146C2E"
  on-success: "#FFFFFF"
  success-container: "#D3F4D9"
  on-success-container: "#0B461B"
  warning: "#844703"
  on-warning: "#FFFFFF"
  warning-container: "#FFDCC3"
  on-warning-container: "#4D2600"
  light:
    primary: "#004369"
    on-primary: "#FFFFFF"
    primary-container: "#005B8D"
    on-primary-container: "#A1D1FF"
    secondary: "#5D5B7D"
    on-secondary: "#FFFFFF"
    secondary-container: "#DAD6FE"
    on-secondary-container: "#5E5B7E"
    tertiary: "#633300"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#844703"
    on-tertiary-container: "#FFBF8D"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FAF8FF"
    on-background: "#191B23"
    surface: "#FAF8FF"
    surface-dim: "#D8D9E5"
    surface-bright: "#FAF8FF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F2F3FE"
    surface-container: "#ECEDF9"
    surface-container-high: "#E7E7F3"
    surface-container-highest: "#E1E2ED"
    on-surface: "#191B23"
    surface-variant: "#DDE3EC"
    on-surface-variant: "#41474F"
    outline: "#717880"
    outline-variant: "#C0C7D0"
    inverse-surface: "#2E3039"
    inverse-on-surface: "#EFF0FC"
    inverse-primary: "#95CCFF"
  dark:
    primary: "#95CCFF"
    on-primary: "#003352"
    primary-container: "#005B8D"
    on-primary-container: "#A1D1FF"
    secondary: "#C6C2EA"
    on-secondary: "#2F2D4C"
    secondary-container: "#4A4869"
    on-secondary-container: "#BCB8DF"
    tertiary: "#FFB77C"
    on-tertiary: "#4D2600"
    tertiary-container: "#844703"
    on-tertiary-container: "#FFBF8D"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#11131B"
    on-background: "#E1E2ED"
    surface: "#11131B"
    surface-dim: "#11131B"
    surface-bright: "#363942"
    surface-container-lowest: "#0B0E16"
    surface-container-low: "#191B23"
    surface-container: "#1D1F28"
    surface-container-high: "#272A32"
    surface-container-highest: "#32343D"
    on-surface: "#E1E2ED"
    surface-variant: "#41474F"
    on-surface-variant: "#C0C7D0"
    outline: "#8B919A"
    outline-variant: "#41474F"
    inverse-surface: "#E1E2ED"
    inverse-on-surface: "#2E3039"
    inverse-primary: "#156395"
```

## Typography

**Manrope** drives headlines and KPI numbers for crisp geometric legibility. **Lato** handles all body copy, form labels, and table rows. **Source Code Pro** is reserved for SKUs, invoice IDs, GSTINs, and formula breakdowns. Every currency figure and table column uses `tabular-nums`.

```yaml
typography:
  display-md:
    fontFamily: "Manrope"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-md-mobile:
    fontFamily: "Manrope"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Manrope"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Manrope"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Manrope"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Lato"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Lato"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Lato"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Lato"
    fontSize: 11px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0.3px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

A responsive **Fluid Grid** on mobile (`< 768px`) with a fixed bottom navigation bar, transitioning at `lg:` (`1024px+`) to a persistent left sidebar (`240px`) and a comfortable `max-w-7xl` content grid. Spacing follows a strict `4px` / `8px` rhythm.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 20px
```

## Elevation & Depth

Hierarchy relies on **tonal surface steps** (`surface` → `surface-container-lowest` `#FFFFFF` cards) paired with crisp `1px` `outline-variant` borders. Modals and drawers use a soft diffused shadow (`0 12px 32px rgba(25, 27, 35, 0.12)`).

## Shapes

Clean, approachable corners: `8px` for inputs and buttons, `12px` for cards and tables, and `9999px` for status pills.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and functional (`120ms` `ease-out` for button states and tab switches; `200ms` for drawer and modal entry). Respect `prefers-reduced-motion` and animate only `opacity` and `transform`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

Direct, practical, and Indian-commerce-fluent. Use `₹` with Indian/standard comma grouping and `tabular-nums`. Labels are action-oriented (`Record Sale`, `Add Purchase`, `Export CA Pack`). Never claim a GST return has been filed—label exports as **Draft for CA Review**.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
