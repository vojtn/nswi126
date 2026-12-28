import type { DiscoveredElement, PageSnapshot } from './actions.ts';
import type { Finding, FindingKind, FindingSeverity } from './types.ts';

export interface OracleContext {
  actionIndex: number;
  urlBefore: string;
  urlAfter: string;
  targetOrigin: string;
}

function makeFinding(
  kind: FindingKind,
  severity: FindingSeverity,
  detail: string,
  element: DiscoveredElement | undefined,
  snapshot: PageSnapshot,
  context: OracleContext,
  ordinal: number,
): Finding {
  return {
    id: `${kind}-${context.actionIndex}-${ordinal}`,
    kind,
    severity,
    actionIndex: context.actionIndex,
    urlBefore: context.urlBefore,
    urlAfter: context.urlAfter,
    element: element?.description,
    viewport: snapshot.viewport,
    detail,
    detectedAt: new Date().toISOString(),
  };
}

/** Evaluate geometry, interactive visibility, occlusion, and link destinations. */
export function evaluatePageOracles(snapshot: PageSnapshot, context: OracleContext): Finding[] {
  const findings: Finding[] = [];
  let ordinal = 0;
  const add = (
    kind: FindingKind,
    severity: FindingSeverity,
    detail: string,
    element?: DiscoveredElement,
  ) => findings.push(makeFinding(kind, severity, detail, element, snapshot, context, ordinal++));

  for (const element of snapshot.elements) {
    const label = element.description.name ?? `${element.tag} control`;
    if (element.visible && element.enabled && element.outsideViewport) {
      add(
        'element-outside-viewport',
        'warning',
        `${label} extends beyond the ${snapshot.viewport.width}x${snapshot.viewport.height} viewport.`,
        element,
      );
    }
    if (element.hiddenInteractive) {
      add(
        'hidden-interactive-control',
        'warning',
        `${label} is interactive but hidden visually or from the accessibility tree.`,
        element,
      );
    }
    if (element.occluded) {
      add('occluded-control', 'warning', `${label} is covered at its center point by another element.`, element);
    }
    if (element.tag === 'a' && element.href) {
      let isUnexpected = false;
      try {
        isUnexpected = new URL(element.href).origin !== context.targetOrigin;
      } catch {
        isUnexpected = true;
      }
      if (isUnexpected) {
        add(
          'unexpected-navigation',
          'warning',
          `Link destination ${element.href} is outside the authorized target origin and was not followed.`,
          element,
        );
      }
    }
  }

  return findings;
}

export function createPageErrorFinding(
  message: string,
  snapshot: PageSnapshot,
  context: OracleContext,
  ordinal: number,
): Finding {
  return makeFinding('page-error', 'error', message, undefined, snapshot, context, ordinal);
}

export function createActionFailureFinding(
  message: string,
  element: DiscoveredElement,
  snapshot: PageSnapshot,
  context: OracleContext,
): Finding {
  return makeFinding('action-failed', 'error', message, element, snapshot, context, 0);
}