import type { Page } from '@playwright/test';
import type { ActionKind, ElementDescription } from './types.ts';
import type { RandomSource } from './random.ts';

export interface DiscoveredElement {
  selector: string;
  description: ElementDescription;
  tag: string;
  visible: boolean;
  enabled: boolean;
  clickable: boolean;
  hoverable: boolean;
  fillable: boolean;
  hiddenInteractive: boolean;
  outsideViewport: boolean;
  occluded: boolean;
  href?: string;
  inputType?: string;
  fillValues: string[];
}

export interface PageSnapshot {
  elements: DiscoveredElement[];
  viewport: { width: number; height: number };
}

export interface ActionPlan {
  kind: ActionKind;
  selector: string;
  element: ElementDescription;
  value?: string;
  href?: string;
}

/** Read the current interactive DOM; callers invoke this again after every action. */
export async function scanInteractiveElements(page: Page): Promise<PageSnapshot> {
  return page.evaluate(() => {
    const selector = 'a[href], button, input, select, textarea';
    const elements = [...document.querySelectorAll<HTMLElement>(selector)].filter((element) => {
      return !(element instanceof HTMLInputElement && element.type === 'hidden');
    });

    function uniqueSelector(element: HTMLElement): string {
      if (element.id) {
        const byId = `#${CSS.escape(element.id)}`;
        if (document.querySelectorAll(byId).length === 1) return byId;
      }

      const parts: string[] = [];
      let current: HTMLElement | null = element;
      while (current) {
        let part = current.tagName.toLowerCase();
        if (current.id && document.querySelectorAll(`#${CSS.escape(current.id)}`).length === 1) {
          part += `#${CSS.escape(current.id)}`;
          parts.unshift(part);
          break;
        }

        const parent: HTMLElement | null = current.parentElement;
        if (parent) {
          const sameTag = [...parent.children].filter((child) => child.tagName === current?.tagName);
          if (sameTag.length > 1) part += `:nth-of-type(${sameTag.indexOf(current) + 1})`;
        }
        parts.unshift(part);
        current = parent;
      }

      return parts.join(' > ');
    }

    function roleFor(element: HTMLElement): string | undefined {
      const explicit = element.getAttribute('role');
      if (explicit) return explicit;
      if (element instanceof HTMLAnchorElement) return 'link';
      if (element instanceof HTMLButtonElement) return 'button';
      if (element instanceof HTMLSelectElement) return element.multiple ? 'listbox' : 'combobox';
      if (element instanceof HTMLTextAreaElement) return 'textbox';
      if (element instanceof HTMLInputElement) {
        if (['button', 'submit', 'reset'].includes(element.type)) return 'button';
        if (['checkbox', 'radio'].includes(element.type)) return element.type;
        return 'textbox';
      }
      return undefined;
    }

    function accessibleName(element: HTMLElement): string | undefined {
      const ariaLabel = element.getAttribute('aria-label')?.trim();
      if (ariaLabel) return ariaLabel;
      const labelledBy = element.getAttribute('aria-labelledby');
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim())
          .filter(Boolean)
          .join(' ');
        if (text) return text;
      }
      const labels = (element as HTMLInputElement).labels;
      const labelText = labels ? [...labels].map((label) => label.textContent?.trim()).filter(Boolean).join(' ') : '';
      return labelText || element.innerText?.trim() || element.getAttribute('title') || element.id || undefined;
    }

    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      elements: elements.map((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        let opacity = 1;
        let ancestor: HTMLElement | null = element;
        while (ancestor) {
          opacity *= Number.parseFloat(getComputedStyle(ancestor).opacity || '1');
          ancestor = ancestor.parentElement;
        }

        const visible =
          rect.width > 0 &&
          rect.height > 0 &&
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          style.visibility !== 'collapse' &&
          opacity > 0;
        const nativeDisabled =
          (element instanceof HTMLButtonElement ||
            element instanceof HTMLInputElement ||
            element instanceof HTMLSelectElement ||
            element instanceof HTMLTextAreaElement) &&
          element.disabled;
        const enabled = !nativeDisabled && element.getAttribute('aria-disabled') !== 'true' && !element.closest('[inert]');
        const hitX = rect.left + rect.width / 2;
        const hitY = rect.top + rect.height / 2;
        const inViewport = hitX >= 0 && hitX < window.innerWidth && hitY >= 0 && hitY < window.innerHeight;
        const hit = inViewport ? document.elementFromPoint(hitX, hitY) : null;
        const receivesPointer = Boolean(hit && (hit === element || element.contains(hit))) && style.pointerEvents !== 'none';
        const fillValues: string[] = [];
        let fillable = false;

        if (element instanceof HTMLSelectElement) {
          fillable = true;
          fillValues.push(...[...element.options].filter((option) => !option.disabled).map((option) => option.value));
        } else if (element instanceof HTMLTextAreaElement) {
          fillable = true;
          fillValues.push('');
        } else if (element instanceof HTMLInputElement) {
          const inputType = element.type.toLowerCase();
          if (['text', 'email', 'search', 'tel', 'url', 'number'].includes(inputType)) {
            fillable = true;
            fillValues.push('');
          }
        }

        const clickable =
          element instanceof HTMLAnchorElement ||
          element instanceof HTMLButtonElement ||
          (element instanceof HTMLInputElement &&
            ['button', 'submit', 'reset', 'checkbox', 'radio'].includes(element.type.toLowerCase()));
        const description: ElementDescription = {
          role: roleFor(element),
          name: accessibleName(element),
          tag: element.tagName.toLowerCase(),
          rect: {
            x: rect.left + window.scrollX,
            y: rect.top + window.scrollY,
            width: rect.width,
            height: rect.height,
          },
        };

        return {
          selector: uniqueSelector(element),
          description,
          tag: element.tagName.toLowerCase(),
          visible,
          enabled,
          clickable,
          hoverable: true,
          fillable,
          hiddenInteractive:
            enabled &&
            ((visible && Boolean(element.closest('[aria-hidden="true"], [hidden]'))) ||
              (!visible && inViewport && receivesPointer)),
          outsideViewport:
            rect.left < 0 || rect.top < 0 || rect.right > window.innerWidth || rect.bottom > window.innerHeight,
          occluded:
            visible &&
            enabled &&
            inViewport &&
            Boolean(hit && hit !== element && !element.contains(hit)),
          href: element instanceof HTMLAnchorElement ? element.href : undefined,
          inputType: element instanceof HTMLInputElement ? element.type.toLowerCase() : undefined,
          fillValues,
        };
      }),
    };
  });
}

function valueFor(element: DiscoveredElement, seed: number, step: number, optionValue?: string): string {
  if (element.tag === 'select') return optionValue ?? '';
  if (element.tag === 'textarea') return `fuzzer-${seed}-${step}`;
  if (element.inputType === 'number') return String((seed + step) % 1000);
  if (element.inputType === 'url') return `https://example.test/${seed}-${step}`;
  if (element.inputType === 'tel') return '5550100000';
  if (element.description.role === 'textbox') {
    if (element.description.name?.toLowerCase().includes('email')) return `fuzzer-${seed}-${step}@example.test`;
  }
  return `fuzzer-${seed}-${step}`;
}

/** Select from the current choices in stable DOM order using the run PRNG. */
export function chooseAction(
  snapshot: PageSnapshot,
  random: RandomSource,
  seed: number,
  step: number,
  targetOrigin: string,
): ActionPlan | undefined {
  const plans: ActionPlan[] = [];

  for (const element of snapshot.elements) {
    if (!element.visible || !element.enabled) continue;

    const sameOriginLink = element.href ? new URL(element.href).origin === targetOrigin : false;
    if (element.clickable && (element.tag !== 'a' || sameOriginLink)) {
      plans.push({ kind: 'click', selector: element.selector, element: element.description, href: element.href });
    }
    if (element.fillable) {
      for (const option of element.fillValues) {
        plans.push({
          kind: 'fill',
          selector: element.selector,
          element: element.description,
          value: valueFor(element, seed, step, option),
        });
      }
    }
    if (element.hoverable) {
      plans.push({ kind: 'hover', selector: element.selector, element: element.description });
    }
  }

  plans.push({
    kind: 'scroll',
    selector: 'document.scrollingElement',
    element: {
      role: 'document',
      name: 'Page',
      tag: 'body',
      rect: { x: 0, y: 0, width: snapshot.viewport.width, height: snapshot.viewport.height },
    },
  });

  return random.pick(plans);
}

export async function executeAction(page: Page, plan: ActionPlan, timeoutMs: number): Promise<void> {
  if (plan.kind === 'scroll') {
    await page.mouse.wheel(0, 480);
    return;
  }

  const locator = page.locator(plan.selector);
  if (plan.kind === 'click') {
    await locator.click({ timeout: timeoutMs });
  } else if (plan.kind === 'fill') {
    const element = plan.element.tag;
    if (element === 'select') {
      await locator.selectOption(plan.value ?? '', { timeout: timeoutMs });
    } else {
      await locator.fill(plan.value ?? '', { timeout: timeoutMs });
    }
  } else {
    await locator.hover({ timeout: timeoutMs });
  }
}