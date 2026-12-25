/** Schemas for the ids that `Management` accepts. Use them to decode an id from a request or from your database. */
export {
  EnvironmentIdSchema as EnvironmentId,
  FlagIdSchema as FlagId,
  ProjectIdSchema as ProjectId,
  SdkKeyIdSchema as SdkKeyId,
} from "@louver/contracts/id";

export { SegmentIdSchema as SegmentId } from "@louver/contracts/segment/id";

export { UserIdSchema as UserId } from "@louver/contracts/user/user";
