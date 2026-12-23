import crypto from "node:crypto";

export interface ParsedQrToken {
    version: string;
    sessionId: string;
    bucket: number;
    signature: string;
}

export type TokenVerifyResult =
    | { valid: true; bucket: number; isGraceWindow: boolean; elapsedGraceMs: number }
    | { valid: false; reason: "INVALID_FORMAT" | "INVALID_SIGNATURE" | "EXPIRED_TOKEN"; bucketDelta?: number };

export const generateSessionSecret = (): string =>
    crypto.randomBytes(32).toString("hex");

export const getDhakaDateString = (date: Date = new Date()): string =>
    new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Dhaka",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(date);

export const getTimeBucket = (utcMs: number, rotationSeconds: number): number => {
    const stepMs = Math.max(1, rotationSeconds) * 1000;
    return Math.floor(utcMs / stepMs);
};

export const signQrToken = (
    sessionId: string,
    bucket: number,
    secret: string
): string => {
    const message = `${sessionId}:${bucket}`;
    const digest = crypto
        .createHmac("sha256", secret)
        .update(message)
        .digest()
        .subarray(0, 16)
        .toString("base64url");
    return `v1.${sessionId}.${bucket}.${digest}`;
};

export const parseQrToken = (token: string): ParsedQrToken | null => {
    const parts = token.trim().split(".");
    if (parts.length !== 4) return null;
    const [version, sessionId, bucketRaw, signature] = parts;
    if (version !== "v1" || !sessionId || !bucketRaw || !signature) return null;
    const bucket = Number(bucketRaw);
    if (!Number.isInteger(bucket) || bucket < 0) return null;
    return { version, sessionId, bucket, signature };
};

export const verifyQrToken = (
    parsed: ParsedQrToken,
    secret: string,
    rotationSeconds: number,
    graceSeconds: number,
    nowUtcMs: number = Date.now()
): TokenVerifyResult => {
    const expectedToken = signQrToken(parsed.sessionId, parsed.bucket, secret);
    const expectedSig = expectedToken.split(".")[3]!;

    const actualBuf = Buffer.from(parsed.signature, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (
        actualBuf.length !== expectedBuf.length ||
        !crypto.timingSafeEqual(actualBuf, expectedBuf)
    ) {
        return { valid: false, reason: "INVALID_SIGNATURE" };
    }

    const stepMs = Math.max(1, rotationSeconds) * 1000;
    const currentBucket = Math.floor(nowUtcMs / stepMs);
    const elapsedInCurrentBucketMs = nowUtcMs - currentBucket * stepMs;
    const graceMs = Math.max(0, graceSeconds) * 1000;

    if (parsed.bucket === currentBucket) {
        return {
            valid: true,
            bucket: parsed.bucket,
            isGraceWindow: false,
            elapsedGraceMs: 0,
        };
    }

    // Strict grace window ONLY for the immediately preceding bucket
    if (parsed.bucket === currentBucket - 1 && elapsedInCurrentBucketMs <= graceMs) {
        return {
            valid: true,
            bucket: parsed.bucket,
            isGraceWindow: true,
            elapsedGraceMs: elapsedInCurrentBucketMs,
        };
    }

    return {
        valid: false,
        reason: "EXPIRED_TOKEN",
        bucketDelta: currentBucket - parsed.bucket,
    };
};

export const generateLive4DigitCode = (
    sessionId: string,
    bucket: number,
    secret: string
): string => {
    const message = `code:${sessionId}:${bucket}`;
    const digest = crypto
        .createHmac("sha256", secret)
        .update(message)
        .digest();
    const numeric = digest.readUInt32BE(0) % 10000;
    return String(numeric).padStart(4, "0");
};

export const verifyLive4DigitCode = (
    sessionId: string,
    submittedCode: string,
    secret: string,
    rotationSeconds: number,
    graceSeconds: number,
    nowUtcMs: number = Date.now()
): TokenVerifyResult => {
    const normalized = submittedCode.trim();
    if (!/^\d{4}$/.test(normalized)) {
        return { valid: false, reason: "INVALID_FORMAT" };
    }

    const stepMs = Math.max(1, rotationSeconds) * 1000;
    const currentBucket = Math.floor(nowUtcMs / stepMs);
    const elapsedInCurrentBucketMs = nowUtcMs - currentBucket * stepMs;
    const graceMs = Math.max(0, graceSeconds) * 1000;

    const currentExpected = generateLive4DigitCode(sessionId, currentBucket, secret);
    const actualBuf = Buffer.from(normalized, "utf8");
    const currentBuf = Buffer.from(currentExpected, "utf8");

    if (crypto.timingSafeEqual(actualBuf, currentBuf)) {
        return {
            valid: true,
            bucket: currentBucket,
            isGraceWindow: false,
            elapsedGraceMs: 0,
        };
    }

    // Strict grace window ONLY for the immediately preceding bucket
    if (elapsedInCurrentBucketMs <= graceMs) {
        const prevExpected = generateLive4DigitCode(
            sessionId,
            currentBucket - 1,
            secret
        );
        const prevBuf = Buffer.from(prevExpected, "utf8");
        if (crypto.timingSafeEqual(actualBuf, prevBuf)) {
            return {
                valid: true,
                bucket: currentBucket - 1,
                isGraceWindow: true,
                elapsedGraceMs: elapsedInCurrentBucketMs,
            };
        }
    }

    return {
        valid: false,
        reason: "EXPIRED_TOKEN",
        bucketDelta: 1,
    };
};

export const haversineDistanceMeters = (
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6_371_000; // Earth radius in meters
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) *
            Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) *
            Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
};
