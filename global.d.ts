import type messages from './messages/de.json';

declare module 'next-intl' {
  interface Messages extends Record<string, unknown> {}
  interface AppMessages extends Messages {
    [key: string]: typeof messages[keyof typeof messages];
  }
}

type Messages = typeof messages;

declare global {
  // Enable autocomplete for translation keys
  interface IntlMessages extends Messages {}
}
