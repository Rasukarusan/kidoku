import ReactMarkdown from 'react-markdown'

interface MemoPreviewProps {
  memo: string | null | undefined
  className?: string
}

/**
 * テーブル行などで使うメモのプレビューコンポーネント
 * マークダウンをシンプルにレンダリング
 * 注: マスキング処理はバックエンドで実行済み
 */
export const MemoPreview: React.FC<MemoPreviewProps> = ({
  memo,
  className = '',
}) => {
  if (!memo) return null

  return (
    <div className={`memo-preview ${className}`}>
      <style jsx global>{`
        .memo-preview p {
          margin: 0;
          display: inline;
        }
        .memo-preview h1,
        .memo-preview h2,
        .memo-preview h3 {
          font-weight: 600;
          display: inline;
        }
        .memo-preview ul,
        .memo-preview ol {
          display: inline;
          margin: 0;
          padding: 0;
        }
        .memo-preview li {
          display: inline;
        }
        .memo-preview li::before {
          content: '• ';
        }
        .memo-preview blockquote {
          display: inline;
          font-style: italic;
          color: var(--ui-muted);
        }
        .memo-preview code {
          background-color: var(--ui-code-bg);
          padding: 0 0.25rem;
          border-radius: 0.125rem;
          font-size: 0.875em;
        }
        .memo-preview a {
          color: var(--ui-link);
          text-decoration: underline;
        }
      `}</style>
      <ReactMarkdown
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
            >
              {children}
            </a>
          ),
          // 抜粋では画像を出さず、本文だけを見せる
          img: () => null,
        }}
      >
        {memo}
      </ReactMarkdown>
    </div>
  )
}
