import { Skeleton } from "@/components/ui/skeleton";

/** Trainee-profile skeleton shown while the server page loads. */
export default function TraineeProfileLoading() {
  return (
    <div>
      <div className="mb-6 space-y-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-48" />
      </div>
      <Skeleton className="mb-4 h-8 w-full max-w-md rounded-lg" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-20 rounded-xl" />
        ))}
      </div>
      <Skeleton className="mt-4 h-64 rounded-xl" />
    </div>
  );
}
