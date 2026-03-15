import { memo } from "react";

interface UserMessageProps {
  content: string;
}

export default memo(function UserMessage({ content }: UserMessageProps) {
  return (
    <div className="flex items-start justify-end gap-3 px-4 py-3">
      <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground">
        <p className="whitespace-pre-wrap">{content}</p>
      </div>
      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
        U
      </div>
    </div>
  );
});
