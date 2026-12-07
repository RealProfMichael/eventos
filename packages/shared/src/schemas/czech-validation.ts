import type { ZodErrorMap } from 'zod';

/** Czech fallback for fields without a more specific message in their schema. */
export const czechValidation: ZodErrorMap = (issue) => {
  switch (issue.code) {
    case 'invalid_type':
      return {
        message: issue.received === 'undefined' ? 'Toto pole je povinné.' : 'Údaj má nesprávný formát.',
      };
    case 'too_small':
      return {
        message:
          issue.type === 'string'
            ? `Zadejte alespoň ${issue.minimum} znaků.`
            : `Nejmenší hodnota je ${issue.minimum}.`,
      };
    case 'too_big':
      return {
        message:
          issue.type === 'string'
            ? `Zadejte nejvýše ${issue.maximum} znaků.`
            : `Největší hodnota je ${issue.maximum}.`,
      };
    case 'invalid_string':
      return {
        message: issue.validation === 'email' ? 'Zadejte platný e-mail.' : 'Údaj má nesprávný formát.',
      };
    case 'invalid_enum_value':
    case 'invalid_literal':
      return { message: 'Vyberte platnou možnost.' };
    default:
      return { message: 'Zkontrolujte zadaný údaj.' };
  }
};
