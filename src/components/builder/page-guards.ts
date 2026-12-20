import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";

/**
 * Server-component helper: run a service call and turn an AppError 403/404
 * into Next's notFound(). Any other error bubbles to the error boundary.
 */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof AppError && (error.status === 403 || error.status === 404)) notFound();
    throw error;
  }
}
