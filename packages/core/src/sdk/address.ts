/** Where the addresses for the SDKs start. The version is the one of the protocol, not of a package. */
export const sdkPath = "/louver/sdk/v1";

/** What to tell the developer if nothing answers at that address. The server can still get an update, so this does not end the connection for good. */
export const missingServer = "Louver is not at this `url`, or it is too old";
