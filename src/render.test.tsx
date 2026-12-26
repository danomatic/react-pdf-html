import * as React from 'react';
// const stringify = require('json-stringify-safe');
import { HtmlContent, HtmlElement } from './parse.js';
import renderHtml, {
  bucketElements,
  collapseWhitespace,
  hasBlockContent,
} from './render.js';

const scrub = (object: any) => {
  if (Array.isArray(object)) {
    object.forEach(scrub);
  } else if (object && typeof object === 'object') {
    if (object.parentNode) {
      delete object.parentNode;
    }
    if (object.childNodes) {
      delete object.childNodes;
    }
    Object.keys(object).forEach((key) => scrub(object[key]));
  }
};

import ReactPDF, {
  Text,
  View,
  Page,
  Document,
  Font,
  renderToString,
} from '@react-pdf/renderer';
import * as path from 'path';
import renderers, {
  renderBlock,
  renderCell,
  renderNoop,
  renderPassThrough,
} from './renderers.js';
import { fetchStylesheets } from './remoteCss.js';

const inlineElement: HtmlElement = {
  tag: 'span',
} as HtmlElement;

const blockElement: HtmlElement = {
  tag: 'div',
} as HtmlElement;

describe('render', () => {
  describe('collapseWhitespace', () => {
    it('Should reduce all continuous whitespace to a single space', () => {
      expect(collapseWhitespace('\n\n foo  \t  bar  ')).toBe(' foo bar ');
    });
  });

  describe('bucketElements', () => {
    it('Should bucket elements and trim strings correctly with collapse: true', () => {
      const stringContent = `  foo
      bar
      
      `;

      const elements: HtmlContent = [
        blockElement,
        blockElement,
        inlineElement,
        stringContent,
        blockElement,
      ];

      const bucketed = bucketElements(elements, true);

      expect(bucketed).toEqual([
        { hasBlock: true, content: [blockElement, blockElement] },
        { hasBlock: false, content: [inlineElement, '  foo\n      bar'] },
        { hasBlock: true, content: [blockElement] },
      ]);
    });

    it('Should bucket elements and not trim strings with collapse: false', () => {
      const stringContent = `  foo
      bar
      
      `;

      const elements: HtmlContent = [
        blockElement,
        blockElement,
        inlineElement,
        stringContent,
        blockElement,
      ];

      const bucketed = bucketElements(elements, false);

      expect(bucketed).toEqual([
        { hasBlock: true, content: [blockElement, blockElement] },
        { hasBlock: false, content: [inlineElement, stringContent] },
        { hasBlock: true, content: [blockElement] },
      ]);
    });
  });

  describe('hasBlockContent', () => {
    it('Should return false for string elements', () => {
      expect(hasBlockContent('')).toBe(false);
    });

    it('Should return false for inline elements', () => {
      expect(hasBlockContent(inlineElement)).toBe(false);
    });

    it('Should return true for block elements', () => {
      expect(hasBlockContent(blockElement)).toBe(true);
    });

    it('Should return true for inline elements with block content', () => {
      const inlineElementWithBlockContent: HtmlElement = {
        tag: 'span' as any,
        content: [blockElement],
      } as HtmlElement;
      expect(hasBlockContent(inlineElementWithBlockContent)).toBe(true);
    });

    it('Should return true for anchor elements with block content', () => {
      const anchorWithBlockContent: HtmlElement = {
        tag: 'a' as any,
        content: [blockElement],
      } as HtmlElement;
      expect(hasBlockContent(anchorWithBlockContent)).toBe(true);
    });

    it('Should return false for anchor elements with inline content', () => {
      const anchorWithInlineContent: HtmlElement = {
        tag: 'a' as any,
        content: [inlineElement],
      } as HtmlElement;
      expect(hasBlockContent(anchorWithInlineContent)).toBe(false);
    });

    it('Should return false for inline elements with inline content', () => {
      const inlineElementWithBlockContent: HtmlElement = {
        tag: 'span' as any,
        content: [inlineElement],
      } as HtmlElement;
      expect(hasBlockContent(inlineElementWithBlockContent)).toBe(false);
    });
  });

  describe('renderHtml', () => {
    it('Should correctly merge styles', () => {
      const result1 = renderHtml('<p></p>', {
        style: {
          color: 'blue',
        },
      });
      expect(result1.props.style).toEqual([
        { color: 'blue' },
        { fontSize: 18 },
      ]);

      const result2 = renderHtml('<p></p>', {
        style: [
          {
            color: 'blue',
          },
        ],
      });
      expect(result2.props.style).toEqual([
        { color: 'blue' },
        { fontSize: 18 },
      ]);
    });

    it('Should be able to render external CSS', async () => {
      const html = `<html>
  <head>
    <link
      rel="stylesheet"
      href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css"
      integrity="sha384-T3c6CoIi6uLrA9TneNEoa7RxnatzjcDSCmG1MXxSR1GAsXEV/Dwwykc2MPK8M2HN"
      crossorigin="anonymous" />
  </head>
  
  <body>
    <div></div>
  </body>
</html>`;

      const stylesheets = await fetchStylesheets(html);
      // console.log(stylesheets);

      const rendered = renderHtml(html, { stylesheet: stylesheets });
      console.log(rendered);
    });

    it('Should use a custom renderer', () => {
      const foo = jest.fn();

      const html = '<foo>Custom Content</foo>';
      const rootView = renderHtml(html, {
        renderers: {
          foo,
        },
      });
      expect(rootView.type).toBe(View);
      const firstChild = rootView.props.children;
      expect(firstChild.type).toBe(foo);
    });

    it('Should render a link with text inside it', () => {
      const html = '<a href="http://google.com">link text</a>';
      const rootView = renderHtml(html);
      expect(rootView.type).toBe(View);

      const a = rootView.props.children;
      expect(a.type).toBe(renderers.a);
      expect(a.props.element.tag).toBe('a');

      const aText = a.props.children;
      expect(aText.type).toBe(Text);
      expect(aText.props.children).toEqual('link text');
    });

    it('Should render inline elements with proper text wrapper', () => {
      const html = `<p>Paragraph with <strong>bold</strong>, <i>italic</i>, <u>underline</u> and <s>strikethrough</s></p>`;
      const rootView = renderHtml(html);
      expect(rootView.type).toBe(View);

      const p = rootView.props.children;
      expect(p.props.element.tag).toBe('p');
      expect(p.type).toBe(renderBlock);

      const pText = p.props.children;
      expect(pText.type).toBe(Text);
      expect(pText.props.children.length).toBe(8);
    });

    it('Should render keep spaces around custom elements', () => {
      const html = `<p>Paragraph with <CustomElement /> between text</p>`;
      const rootView = renderHtml(html, {
        renderers: {
          customelement: () => <View />,
        },
      });
      const p = rootView.props.children.props.children;
      expect(p[0].props.children).toBe('Paragraph with ');
      expect(p[2].props.children).toBe(' between text');
    });

    it('Should render anchors as inline if their content is inline', () => {
      const html = `<p>Link to <a href="//www.google.com">Google</a> using react-pdf-html.</p>`;
      const rootView = renderHtml(html);
      expect(rootView.type).toBe(View);

      const p = rootView.props.children;
      expect(p.props.element.tag).toBe('p');
      expect(p.type).toBe(renderBlock);

      const pText = p.props.children;
      expect(pText.type).toBe(Text);
      expect(pText.props.children.length).toBe(3);

      expect(pText.props.children[0]).toBe('Link to ');

      const anchor = pText.props.children[1];
      expect(anchor.props.element.tag).toBe('a');

      const anchorText = anchor.props.children;
      expect(anchorText.type).toBe(Text);
      expect(anchorText.props.children).toBe('Google');

      expect(pText.props.children[2]).toBe(' using react-pdf-html.');
    });

    it('Should render span as block style suggests it is block', () => {
      const html = `<p>Expecting <span style="display: block">block text!</span> to render correctly</p>`;
      const rootView = renderHtml(html);
      expect(rootView.type).toBe(View);

      const p = rootView.props.children;
      expect(p.props.element.tag).toBe('p');
      expect(p.type).toBe(renderBlock);
      expect(p.props.children.length).toBe(3);

      const pText1 = p.props.children[0];
      expect(pText1.type).toBe(Text);
      expect(pText1.props.children).toBe('Expecting');

      const blockSpan = p.props.children[1];
      expect(blockSpan.props.element.tag).toBe('span');
      expect(blockSpan.type).toBe(renderBlock);
      const spanText = blockSpan.props.children;
      expect(spanText.type).toBe(Text);
      expect(spanText.props.children).toBe('block text!');

      const pText2 = p.props.children[2];
      expect(pText2.type).toBe(Text);
      expect(pText2.props.children).toBe('to render correctly');
    });

    it('Should apply background-color to child elements', () => {
      const content = `
<style>
.highlightClass {
  background-color: #ffff00;
}
</style>
<p><span class="highlightClass"><span style="color: blue;">Blue text</span></span></p>
`;

      const rootView = renderHtml(content);

      expect(rootView.type).toBe(View);
      expect(rootView.props.children.length).toBe(2);

      const p = rootView.props.children[1];
      expect(p.props.element.tag).toBe('p');

      const span = p.props.children;
      expect(span.props.element.tag).toBe('span');
      expect(span.props.style).toEqual([
        {
          backgroundColor: '#ffff00',
        },
      ]);
    });

    it('Should wrap a string child of a block element', () => {
      const content = `
<p>Text block</p>
`;

      const rootView = renderHtml(content);

      expect(rootView.type).toBe(View);

      const p = rootView.props.children;
      expect(p.props.element.tag).toBe('p');

      const text = p.props.children;
      expect(text.type).toBe(Text);

      const string = text.props.children;
      expect(string).toBe('Text block');
    });

    it('Should wrap mixed inline child elements', () => {
      const content = `
<p>Text block<span>and more</span></p>
`;

      const rootView = renderHtml(content);

      expect(rootView.type).toBe(View);

      const p = rootView.props.children;
      expect(p.props.element.tag).toBe('p');

      const text = p.props.children;
      expect(text.type).toBe(Text);

      const string = text.props.children[0];
      expect(string).toBe('Text block');

      const span = text.props.children[1];
      expect(span.props.element.tag).toBe('span');
      expect(span.props.children).toBe('and more');
    });

    it('Should render table widths', () => {
      const content = `
<table>
    <tbody>
        <tr>
            <td>foo</td>
            <td>bar</td>
            <td>foobar</td>
        </tr>
        <tr>
            <td colspan="2">foobar</td>
            <td style="width: 10%">foo</td>
        </tr>
    </tbody>
</table>
`;

      const rootView = renderHtml(content);

      expect(rootView.type).toBe(View);

      const table = rootView.props.children;
      expect(table.type).toBe(renderers.table);
      expect(table.props.element.tag).toBe('table');

      const tbody = table.props.children;
      expect(tbody.props.element.tag).toBe('tbody');

      const row1 = tbody.props.children[0];
      expect(row1.props.element.tag).toBe('tr');

      const row1Col1 = row1.props.children[0];
      expect(row1Col1.props.element.tag).toBe('td');

      const renderedRow1Col1 = renderCell(row1Col1.props);
      console.log(
        'renderedRow1Col1',
        JSON.stringify(renderedRow1Col1, null, 2)
      );
      expect(renderedRow1Col1?.props.style[0].width).toBe('33.33333%');

      const row2 = tbody.props.children[1];
      expect(row2.props.element.tag).toBe('tr');

      const row2Col1 = row2.props.children[0];
      expect(row2Col1.props.element.tag).toBe('td');
      const renderedRow2Col1 = renderCell(row2Col1.props);
      console.log(
        'renderedRow2Col1',
        JSON.stringify(renderedRow2Col1, null, 2)
      );
      expect(renderedRow2Col1?.props.style[0].width).toBe('66.66667%');

      const row2Col2 = row2.props.children[1];
      expect(row2Col2.props.element.tag).toBe('td');
      const renderedRow2Col2 = renderCell(row2Col2.props);
      console.log(
        'renderedRow2Col2',
        JSON.stringify(renderedRow2Col2, null, 2)
      );

      expect(renderedRow2Col2?.props.style[0].width).toBe('33.33333%');
      expect(renderedRow2Col2?.props.style[2].width).toBe('10%');
    });

    it('Should render a PDF with custom font without errors', async () => {
      const fonts = path.resolve(__dirname, 'fonts');

      Font.clear();
      Font.register({
        family: 'Open Sans',
        fonts: [
          { src: fonts + '/Open_Sans/OpenSans-Regular.ttf' },
          { src: fonts + '/Open_Sans/OpenSans-Bold.ttf', fontWeight: 'bold' },
          {
            src: fonts + '/Open_Sans/OpenSans-Italic.ttf',
            fontStyle: 'italic',
          },
          {
            src: fonts + '/Open_Sans/OpenSans-BoldItalic.ttf',
            fontWeight: 'bold',
            fontStyle: 'italic',
          },
        ],
      });

      await Font.load({ fontFamily: 'Open Sans' });

      const content = `<html>
  <style>
    body {
      font-family: 'Open Sans';
    }
  </style>
  <body>
    <p>
        Paragraph with <strong>bold</strong>, <i>italic</i>, <u>underline</u> and <s>strikethrough</s>
        <img src="https://images.unsplash.com/photo-1485546246426-74dc88dec4d9?ixlib=rb-1.2.1&ixid=MnwxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8&auto=format&fit=crop&w=2069&q=80" />
    </p>
    <ul>
        <li>
          First level
          <ul><li>Second level</li></ul>
        </li>
    </ul>
  </body>
</html>`;

      const rootView = renderHtml(content);
      expect(rootView.type).toBe(View);

      const html = rootView.props.children;
      expect(html.type).toBe(renderPassThrough);
      expect(html.props.children.length).toBe(2);

      const style = html.props.children[0];
      expect(style.type).toBe(renderNoop);
      expect(style.props.element.tag).toBe('style');

      const body = html.props.children[1];
      expect(body.type).toBe(renderBlock);
      expect(body.props.element.tag).toBe('body');
      expect(body.props.children.length).toBe(2);

      const p = body.props.children[0];
      expect(p.type).toBe(renderBlock);
      expect(p.props.element.tag).toBe('p');
      expect(p.props.children.length).toBe(2);

      const pText = p.props.children[0];
      expect(pText.type).toBe(Text);
      expect(pText.props.children.length).toBe(8);

      const image = p.props.children[1];
      expect(image.type).toBe(renderers.img);
      expect(image.props.element.tag).toBe('img');

      const ul = body.props.children[1];
      expect(ul.type).toBe(renderBlock);
      expect(ul.props.element.tag).toBe('ul');

      const li = ul.props.children;
      expect(li.props.children.length).toBe(2);

      // pText.props.children.forEach((child: any) => {
      //   if (typeof child === 'string') {
      //     console.log(`"${child}"`);
      //   } else {
      //     console.log(child.props?.element?.tag, child.type);
      //   }
      // });

      const document = (
        <Document>
          <Page size="LETTER">
            <>{rootView}</>
          </Page>
        </Document>
      );

      const pdfString = await renderToString(document);
      // console.log(pdfString);
    });
  });

  it('Should render newline as space between text elements', async () => {
    const content = `<p><strong>hello</strong>
<span> world</span></p>`;

    const rootView = renderHtml(content);
    const rootTextElement = rootView.props.children.props.children;
    expect(rootTextElement.type).toBe('TEXT');
    expect(rootTextElement.props.children.length).toBe(3);
    expect(rootTextElement.props.children[1]).toBe(' ');
    expect(rootTextElement.props.children[2].props.children).toBe('world');
  });

  it.each([
    ['<strong>hello</strong><span> world</span>', 'hello world'],
    ['hello<span><i>  world</i></span>', 'hello world'],
    ['hello<span> </span>world', 'hello world'],
    ['hello<span> </span><span> </span>world', 'hello world'],
    ['<strong>hello </strong><span> world</span>', 'hello world'],
    ['<span> hello</span><i>world</i>', 'helloworld'],
    ['<i></i> hello<span> world</span>', 'hello world'],
    ['hello<span> world </span> again', 'hello world again'],
  ])(
    'Should collapse whitespace across inline elements in %s',
    (html, expected) => {
      const text = (child: React.ReactElement | string): string =>
        typeof child === 'string'
          ? child
          : React.Children.map(child.props.children, text).join('');

      expect(text(renderHtml(`<p>${html}</p>`))).toBe(expected);
    }
  );

  it('Should trim leading whitespace after a line break or block', () => {
    const view = renderHtml(
      '<p>one<br><span> two</span><span style="display:block"> three</span><i> four</i></p>'
    );
    const [first, block, last] = view.props.children.props.children;
    expect(first.props.children[2].props.children).toBe('two');
    expect(block.props.children.props.children).toBe('three');
    expect(last.props.children).toBe('four');
  });

  it('Should preserve inline whitespace when collapse is disabled', () => {
    const view = renderHtml('<p>hello<span>  world</span></p>', {
      collapse: false,
    });
    const span = view.props.children.props.children.props.children[1];
    expect(span.props.children.join('')).toBe('  world');
  });

  it('Should render a PDF with an svg without errors', async () => {
    const content = `<html>
      <body>
        <svg xmlns="http://www.w3.org/2000/svg" width="500" height="300">
          <defs>
            <linearGradient id="linearGrad" x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stop-color="red" stop-opacity="1" />
              <stop offset="100%" style="stop-color:yellow;stop-opacity:1" />
            </linearGradient>

            <radialGradient id="radialGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" style="stop-color:orange;stop-opacity:1" />
              <stop offset="100%" style="stop-color:blue;stop-opacity:1" />
            </radialGradient>

            <clipPath id="starClip">
              <polygon points="100,10 40,198 190,78 10,78 160,198" />
            </clipPath> 
          </defs>

          <rect width="100%" height="100%" fill="url(#linearGrad)" />

          <line x1="30" y1="80" x2="200" y2="250" stroke="black" stroke-width="3" />
          <polyline points="220,50 280,80 250,150 300,200" fill="none" stroke="green" stroke-width="3" />
          <polygon points="320,80 340,140 400,120" fill="url(#radialGrad)" /> 
          <path d="M420,50 C480,80 450,200 400,240" stroke="purple" stroke-width="4" fill="none"/>

          <rect x="230" y="160" width="60" height="30" fill="lightblue" stroke="black" />
          <circle cx="360" cy="220" r="20" fill="pink" />
          <ellipse cx="430" cy="260" rx="30" ry="15" fill="brown" />

          <text x="60" y="60" font-size="24">SVG Shapes</text>
          <text x="90" y="120">
            <tspan>Multiline</tspan>
            <tspan x="90" dy="20">Text</tspan> 
          </text>

          <g clip-path="url(#starClip)">
            <circle cx="100" cy="100" r="80" fill="#f0f" stroke="black" stroke-width="3" />
          </g>
        </svg>
      </body>
    </html>`;

    const rootView = renderHtml(content);
    expect(rootView.type).toBe(View);

    const html = rootView.props.children;
    expect(html.type).toBe(renderPassThrough);

    const body = html.props.children;
    expect(body.type).toBe(renderBlock);
    expect(body.props.element.tag).toBe('body');

    const svg = body.props.children;
    expect(svg.props.element.tag).toBe('svg');
    expect(svg.props.element.attributes).toStrictEqual({
      height: '300',
      width: '500',
      xmlns: 'http://www.w3.org/2000/svg',
    });

    const defs = svg.props.children[0];
    expect(defs.props.element.tag).toBe('defs');
    expect(defs.props.element.attributes).toStrictEqual({});

    const linearGradient = defs.props.children[0];
    expect(linearGradient.props.element.tag).toBe('lineargradient');
    expect(linearGradient.props.element.attributes).toStrictEqual({
      id: 'linearGrad',
      x1: '0%',
      x2: '100%',
      y1: '50%',
      y2: '50%',
    });

    const lStop1 = linearGradient.props.children[0];
    expect(lStop1.props.element.tag).toBe('stop');
    expect(lStop1.props.element.attributes).toStrictEqual({
      offset: '0%',
      'stop-color': 'red',
      'stop-opacity': '1',
    });

    const lStop2 = linearGradient.props.children[1];
    expect(lStop2.props.element.tag).toBe('stop');
    expect(lStop2.props.element.attributes).toStrictEqual({
      offset: '100%',
      style: 'stop-color:yellow;stop-opacity:1',
    });

    const radialGradient = defs.props.children[2];
    expect(radialGradient.props.element.tag).toBe('radialgradient');

    const rStop1 = radialGradient.props.children[0];
    expect(rStop1.props.element.tag).toBe('stop');

    const rStop2 = radialGradient.props.children[1];
    expect(rStop2.props.element.tag).toBe('stop');

    const clipPath = defs.props.children[4];
    expect(clipPath.props.element.tag).toBe('clippath');
    const polygonClip = clipPath.props.children;
    expect(polygonClip.props.element.tag).toBe('polygon');

    const rect = svg.props.children[1];
    expect(rect.props.element.tag).toBe('rect');
    const line = svg.props.children[2];
    expect(line.props.element.tag).toBe('line');
    const polyline = svg.props.children[3];
    expect(polyline.props.element.tag).toBe('polyline');
    const polygon = svg.props.children[4];
    expect(polygon.props.element.tag).toBe('polygon');
    const path = svg.props.children[5];
    expect(path.props.element.tag).toBe('path');
    const rect2 = svg.props.children[6];
    expect(rect2.props.element.tag).toBe('rect');
    const circle = svg.props.children[7];
    expect(circle.props.element.tag).toBe('circle');
    const ellipse = svg.props.children[8];
    expect(ellipse.props.element.tag).toBe('ellipse');
    const text = svg.props.children[9];
    expect(text.props.element.tag).toBe('text');

    const textMulti = svg.props.children[10];
    expect(textMulti.props.element.tag).toBe('text');
    const tspan1 = textMulti.props.children[0];
    expect(tspan1.props.element.tag).toBe('tspan');
    const tspan2 = textMulti.props.children[1];
    expect(tspan2.props.element.tag).toBe('tspan');

    const g = svg.props.children[11];
    expect(g.props.element.tag).toBe('g');
    const gCircle = g.props.children;
    expect(gCircle.props.element.tag).toBe('circle');

    const document = (
      <Document>
        <Page size="LETTER">
          <>{rootView}</>
        </Page>
      </Document>
    );

    const pdfString = await renderToString(document);
  });
});
