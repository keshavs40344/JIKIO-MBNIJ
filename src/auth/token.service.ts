import crypto from "crypto";
import jwt from "jsonwebtoken";
import { AuthenticatedUser, UserRole } from "../types/auth.js";

export class TokenService {
  private readonly jwtSecret: string;
  private readonly expiresIn: string;

  constructor(jwtSecret = process.env.JWT_SECRET, expiresIn = "15m") {
    if (process.env.NODE_ENV === "production" && (
      !jwtSecret || Buffer.byteLength(jwtSecret) < 32 || /placeholder|replace-with/i.test(jwtSecret)
    )) {
      throw new Error("Configure a JWT_SECRET of at least 32 bytes for production.");
    }
    this.jwtSecret = jwtSecret || crypto.randomBytes(32).toString("hex");
    this.expiresIn = expiresIn;
  }

  public signAccessToken(payload: Omit<AuthenticatedUser, "sessionId"> & { sessionId: string }): string {
    return jwt.sign(payload, this.jwtSecret, {
      expiresIn: this.expiresIn as jwt.SignOptions["expiresIn"],
      algorithm: "HS256",
    });
  }

  public verifyAccessToken(token: string): AuthenticatedUser {
    const decoded = jwt.verify(token, this.jwtSecret, { algorithms: ["HS256"] }) as jwt.JwtPayload & {
      userId: string;
      email: string;
      role: UserRole;
      sessionId: string;
      sellerId?: string | null;
    };

    if (!decoded.userId || !decoded.role || !decoded.sessionId) {
      throw new Error("Invalid token claims.");
    }

    return {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
      sessionId: decoded.sessionId,
      sellerId: decoded.sellerId,
    };
  }

  /**
   * Computes SHA-256 hash of a session token for secure database indexing.
   */
  public static hashToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
  }
}
