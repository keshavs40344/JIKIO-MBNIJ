export type ReviewStatus = "PENDING" | "APPROVED" | "REJECTED";
export type ReviewDecision = Exclude<ReviewStatus, "PENDING">;

export interface ReviewText {
  rating: number;
  title: string;
  body: string;
}

export interface PublishedReview extends ReviewText {
  createdAt: Date;
  isDemo: boolean;
}

export interface ReviewSummary {
  counts: number[];
  reviews: PublishedReview[];
}

export interface ReviewPurchase {
  orderItemId: string;
  isDemo: boolean;
}

export interface ReviewForModeration extends PublishedReview {
  id: string;
  productTitle: string;
}

export interface ProductReviewRepository {
  getPublishedReviews(productId: string): Promise<ReviewSummary>;
  findCustomerReview(productId: string, customerId: string): Promise<ReviewStatus | null>;
  findReviewPurchase(productId: string, customerId: string): Promise<ReviewPurchase | null>;
  createProductReview(
    productId: string, customerId: string, purchase: ReviewPurchase, text: ReviewText
  ): Promise<string | null>;
  listReviewsForModeration(status: ReviewStatus, offset: number): Promise<ReviewForModeration[]>;
  moderateProductReview(id: string, decision: ReviewDecision): Promise<boolean>;
}

export const reviewPageSize = 20;
