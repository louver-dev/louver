/**
 * The header with the id of the user whose data a page shows. If somebody else is signed in, the
 * server refuses the request with `Unauthorized` and does nothing. Without the header, the server
 * acts for whoever is signed in.
 */
export const expectedUserHeader = "x-louver-user";
