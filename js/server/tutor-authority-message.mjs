/*
Copyright © 2026 Warmer Sun Education, a sole proprietorship by Tamas Simon

This file is part of Future Forge.

Future Forge is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

Future Forge is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with Future Forge. If not, see <https://www.gnu.org/licenses/>.
*/

/** Shown only when the tutor authority error is actually sign_in_required. */
export const TUTOR_SIGN_IN_MESSAGE = "Sign in to use the tutor on this lesson.";

/**
 * Player-facing copy for an official-tutor denial.
 * Catalog, package, and year failures must not read as "please sign in."
 * @param {string} [error]
 * @returns {string}
 */
export function tutorAuthorityMessage(error) {
  switch (error) {
    case "content_required":
      return "This lesson is paid content. It needs the Content plan.";
    case "subscription_required":
      return "A subscription is required for this lesson.";
    case "sign_in_required":
      return TUTOR_SIGN_IN_MESSAGE;
    case "package_authority_unavailable":
    case "package_catalog_unavailable":
    case "quests_unavailable":
    case "portal_unconfigured":
      return "The lesson catalog is temporarily unavailable. Try again in a moment.";
    case "package_reference_forbidden":
    case "package_revision_unavailable":
    case "package_binding_missing":
      return "This lesson could not be verified for the tutor. Reload the lesson and try again.";
    default:
      return "The tutor could not open this lesson. Try again in a moment.";
  }
}
