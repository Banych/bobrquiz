import { expect, type Locator } from '@playwright/test';

/**
 * A server-rendered element looks ready before React listens to it, and what is
 * typed or clicked until then is lost. React marks the element when it is.
 */
export const untilInteractive = (element: Locator) =>
  expect
    .poll(() =>
      element.evaluate((node) =>
        Object.keys(node).some((key) => key.startsWith('__reactProps'))
      )
    )
    .toBe(true);
