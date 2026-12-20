import { memo } from "react";
import Markdown, { type Components, type UrlTransform } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { BubbleContent } from "@/components/ui/bubble";
import "./reply.css";

const plugins = [remarkGfm, remarkBreaks];

const external = /^(?:https?:\/\/|mailto:)/i;

const onlyExternal: UrlTransform = (url) =>
  external.test(url) ? url : undefined;

const components: Components = {
  a: ({ href, title, children }) => (
    <a href={href} title={title} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
  img: ({ alt }) => alt,
  table: ({ children }) => (
    <div className="tableScroll" tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
};

export const Reply = memo(function Reply({ text }: { text: string }) {
  return (
    <BubbleContent className="reply">
      <Markdown
        remarkPlugins={plugins}
        urlTransform={onlyExternal}
        components={components}
      >
        {text}
      </Markdown>
    </BubbleContent>
  );
});
