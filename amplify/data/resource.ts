import { type ClientSchema, a, defineData } from '@aws-amplify/backend';

const schema = a.schema({
  UserProfile: a.model({
    userId: a.id().required(),
    email: a.string().required(),
    displayName: a.string().required(),
    studySubject: a.string().required(),
    targetPassYear: a.integer().required(),
    fiscalYearMinutes: a.integer().default(0),
    streakDays: a.integer().default(0),
    titleBadge: a.string().default('駆け出し受験生'),
    lastStudyDate: a.string(),
    planStatus: a.enum(['NONE', 'TRIAL', 'ACTIVE', 'EXPIRED']),
    trialEndsAt: a.datetime(),
    stripeCustomerId: a.string(),
    stripeSubscriptionId: a.string(),
  }).authorization((allow) => [
    allow.authenticated(),
    allow.guest().to(['read', 'update']),
  ]),

  UserBlock: a.model({
    blockerId: a.string().required(),
    blockedUserId: a.string().required(),
    reason: a.string(),
  }).authorization((allow) => [allow.authenticated()]),

  StudyRoom: a.model({
    roomType: a.enum(['RANDOM', 'ORIGINAL', 'CHAT']),
    subject: a.string().required(),
    chatTheme: a.string(),
    hostUserId: a.string().required(),
    hostName: a.string().required(),
    status: a.enum(['WAITING', 'ACTIVE', 'FINISHED']),
    maxCapacity: a.integer().default(3),
    currentCount: a.integer().default(1),
    zoomUrl: a.string(),
  }).authorization((allow) => [allow.authenticated()]),

  RoomParticipant: a.model({
    roomId: a.string().required(),
    userId: a.string().required(),
    displayName: a.string().required(),
    studySubject: a.string().required(),
    targetPassYear: a.integer().default(2027),
    fiscalYearMinutes: a.integer().default(0),
    streakDays: a.integer().default(0),
    titleBadge: a.string().default('駆け出し受験生'),
    goalDeclaration: a.string(),
    isMuted: a.boolean().default(false),
    reflectionText: a.string(),
    achievedGoal: a.boolean(),
    isActive: a.boolean().default(true),
  }).authorization((allow) => [allow.authenticated()]),

  SnsPost: a.model({
    authorId: a.string().required(),
    authorName: a.string().required(),
    authorTitle: a.string().default('駆け出し受験生'),
    postType: a.enum(['X_SHORT', 'BLOG']),
    title: a.string(),
    content: a.string().required(),
    subjectTag: a.string(),
    studyMinutesAttached: a.integer(),
  }).authorization((allow) => [allow.authenticated()]),

  StudyLog: a.model({
    userId: a.string().required(),
    subject: a.string().required(),
    minutes: a.integer().required(),
    source: a.enum(['ROOM_AUTO', 'MANUAL']),
    recordedDate: a.string().required(),
  }).authorization((allow) => [allow.authenticated()]),
});

export type Schema = ClientSchema<typeof schema>;
export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: 'userPool' },
});
