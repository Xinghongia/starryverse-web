import { describe, expect, it } from 'vitest';
import {
  decodeEntities,
  parseAwardPage,
  parseBookCards,
  parseBookDetail,
  parseChapter,
  parseDirectory,
  parseLoginResult,
  parseDownloadPage,
  parsePagination,
  parseRegisterResult,
  parseReviewThread,
  parseReviewThreads,
  parseShelf,
  parseTags,
  parseUserDetail,
} from '../server/wenku8/html';

const CARD_LIST = `
<div style="width:373px;height:136px;float:left;margin:5px 0px 5px 5px;">
<div style="width:95px;float:left;">
<a href="/book/3110.htm" title="春夏秋冬代行者">
<img src="http://img.wenku8.com/image/3/3110/3110s.jpg" height="130" width="90"/>
</a></div>
<div style="margin-top:2px;">
  <b><a style="font-size:13px;" href="/book/3110.htm" title="春夏秋冬代行者" target="_blank">春夏秋冬代行者</a></b>
  <p>作者:晓佳奈/分类:电击文库</p>
  <p>更新:2026-11-30/字数:1221K/连载中/<span class="hottext">已动画化</span></p>
  <p>Tags:<span style="font-weight:bold;color: #1b74bc;">奇幻 冒险 战斗</span></p>
  <p>简介:「春天——已降临于此地。」在只有冬季的世界里，难忍孤独的冬天…</p>
  <p><a href="/book/3110.htm" target="_blank">我要阅读</a></p>
</div>
</div>
<div style="width:373px;height:136px;float:left;margin:5px 0px 5px 5px;">
<div style="width:95px;float:left;">
<a href="/book/934.htm" title="放课后的百物语">
<img src="http://img.wenku8.com/image/0/934/934s.jpg" height="130" width="90"/>
</a></div>
<div style="margin-top:2px;">
  <b><a style="font-size:13px;" href="/book/934.htm" title="放课后的百物语" target="_blank">放课后的百物语</a></b>
  <p>作者:峰守ひろかず/分类:电击文库</p>
  <p>更新:2026-11-30/字数:1141K/已完结</p>
  <p>Tags:<span>奇幻 校园</span></p>
  <p>简介:美术部员在夜晚…</p>
</div>
</div>
<em id="pagestats">1/224</em>
`;

const BOOK_DETAIL = `
<table>
<tr><td><span style="font-size:16px; font-weight: bold;"><b>败北女角太多了！(败犬女主太多了！)</b>[<a href="/modules/article/uservote.php?id=3057">推一下!</a>]</span></td></tr>
<tr>
<td>文库分类：小学馆</td>
<td>小说作者：雨森焚火 </td>
<td>文章状态：连载中</td>
<td>最后更新：2026-11-28</td>
<td>全文长度：1284925字</td>
</tr>
</table>
<img src="http://img.wenku8.com/image/3/3057/3057s.jpg" />
<span class="hottext"><b>作品Tags：校园 欢乐向 青春 恋爱</b></span>
<span class="hottext"><b>作品热度：S级，当前热度上升指数为：S级</b></span>
<b>本作已动画化(含OVA/剧场版)</b>
<span class="hottext">最近章节：</span><br /><span style="font-size:14px;"><a href="/novel/3/3057/184159.htm">短篇 入殿纪念短篇</a></span><br />
<span class="hottext">内容简介：</span><br /><span style="font-size:14px;">平常担任班上背景人物的我──温水和彦。<br />「他明明说过要娶我当新娘。」</span><br />
<div style="text-align:center"><a href="https://www.wenku8.cc/modules/article/authorarticle.php?author=雨森焚火" target=_blank>同作者作品</a></div>
<div><a href="https://www.wenku8.cc/modules/article/packshow.php?id=3057&type=txt">TXT简繁分卷</a></div>
<div><a href="https://www.wenku8.cc/modules/article/packshow.php?id=3057&type=txtfull">TXT简繁全本</a></div>
<div><a href="https://www.wenku8.cc/modules/article/packshow.php?id=3057&type=umd">UMD全本下载</a></div>
<div><a href="https://www.wenku8.cc/modules/article/packshow.php?id=3057&type=jar">JAR全本下载</a></div>
`;

const DOWNLOAD_TXT = `
<table class="grid" width="100%" align="center">
<caption>《败北女角太多了！》TXT分卷下载</caption>
<tr><th>分卷内容</th><th>本地高速下载</th><th>地址二</th></tr>
<tr>
<td class="odd">第一卷</td>
<td class="even"><a href="https://dl.wenku8.com/packtxt.php?aid=3057&vid=125415&type=gbk">简体(G)</a>
<a href="https://dl.wenku8.com/packtxt.php?aid=3057&vid=125415&type=utf-8">简体(U)</a>
<a href="https://dl.wenku8.com/packtxt.php?aid=3057&vid=125415&type=big5">繁体(U)</a></td>
<td class="even"><a href="https://dl.wenku8.com/packtxt.php?aid=3057&vid=125415&aname=x&vname=y&type=gbk">简体(G)</a></td>
</tr>
<tr>
<td class="odd">第二卷</td>
<td class="even"><a href="https://dl.wenku8.com/packtxt.php?aid=3057&vid=129868&type=gbk">简体(G)</a></td>
</tr>
</table>
`;

const DOWNLOAD_FULL = `
<table class="grid" width="100%" align="center">
<caption>《败北女角太多了！》TXT全文下载</caption>
<tr><td class="even">
简体(G)（<a href="https://dl.wenku8.com/down.php?type=txt&node=1&id=3057">载点一</a>
<a href="https://dl.wenku8.com/down.php?type=txt&node=2&id=3057">载点二</a>）
简体(U)（<a href="https://dl.wenku8.com/down.php?type=utf8&node=1&id=3057">载点一</a>）
繁体(U)（<a href="https://dl.wenku8.com/down.php?type=big5&node=1&id=3057">载点一</a>）
</td></tr>
</table>
`;

const REVIEW_LIST = `
<table class="grid" width="100%" align="center">
  <tr align="center">
    <td width="54%" class="title">主题</td>
    <td width="12%" class="title">回复/查看</td>
    <td width="17%" class="title">发表人</td>
    <td width="15%" class="title">回复时间</td>
  </tr>
  <tr>
    <td class="odd"><a href="https://www.wenku8.cc/modules/article/reviewshow.php?rid=322730">闷骚温水</a></td>
    <td align="center" class="even">0/9</td>
    <td align="center" class="odd"><a href="https://www.wenku8.cc/userpage.php?uid=1480333" target="_blank">殘枝枯木</a></td>
    <td align="center" class="even">2026-11-30 13:31:26<!----></td>
  </tr>
  <tr>
    <td class="odd"><a href="https://www.wenku8.cc/modules/article/reviewshow.php?rid=322679">2027的这本轻小说真厉害榜单已经出了？</a></td>
    <td align="center" class="even">2/215</td>
    <td align="center" class="odd"><a href="https://www.wenku8.cc/userpage.php?uid=2025771" target="_blank">yuipeachpie</a></td>
    <td align="center" class="even">2026-11-30 00:30:32<!----></td>
  </tr>
</table>
`;

const REVIEW_THREAD = `
<table class="grid" width="100%" align="center">
    <tr><th><strong>主题：2027的这本轻小说真厉害榜单已经出了？</strong></th></tr>
</table>
<table class="grid" width="100%" align="center">
    <tr>
        <td width="20%" valign="top" class="odd">
          <div>
            <img src="https://www.wenku8.cc/images/noavatar.jpg" class="avatar" alt="头像"><br />
            <strong><a href="https://www.wenku8.cc/userpage.php?uid=2025771" target="_blank">yuipeachpie</a></strong><br />
            普通会员<br />
            新手上路<br />
            加入日期：2026-10-28<br />
            经　　验：23<br />
            积　　分：23<br />
          </div>
        </td>
        <td width="80%" valign="top" align="right" class="even">
          <div><strong>2027的这本轻小说真厉害榜单已经出了？</strong></div>
          <div>2026-11-29 11:21:49 | <a href="#yid1321931">1#</a></div>
          <hr />
          <div style="width:100%;text-align:left;">2027的这本轻小说真厉害榜单已经出了？</div>
        </td>
    </tr>
</table>
<table class="grid" width="100%" align="center">
    <tr>
        <td width="20%" valign="top" class="odd">
          <div>
            <img src="http://avatar.wenku8.com/374/374883.jpg" class="avatar" alt="头像"><br />
            <strong><a href="https://www.wenku8.cc/userpage.php?uid=374883" target="_blank">hiker514</a></strong><br />
            普通会员<br />
            金牌会员<br />
            加入日期：2018-05-22<br />
            经　　验：1899<br />
            积　　分：1899<br />
          </div>
        </td>
        <td width="80%" valign="top" align="right" class="even">
          <div><strong></strong></div>
          <div>2026-11-29 11:46:12 | <a href="#yid1321934">2#</a></div>
          <hr />
          <div style="width:100%;text-align:left;">第一行<br />
          第二行</div>
        </td>
    </tr>
</table>
<em id="pagestats">1/1</em>
`;

const DIRECTORY = `
<table>
<tr><td class="vcss" colspan="4" vid="125415">第一卷</td></tr>
<tr>
<td class="ccss"><a href="125416.htm">序</a></td>
<td class="ccss"><a href="125417.htm">第一败</a></td>
<td class="ccss">&nbsp;</td>
<td class="ccss">&nbsp;</td>
</tr>
<tr><td class="vcss" colspan="4" vid="129868">第二卷</td></tr>
<tr>
<td class="ccss"><a href="129869.htm">序</a></td>
<td class="ccss"><a href="129870.htm">插图</a></td>
</tr>
</table>
`;

const CHAPTER = `
<div id="title">第一卷 插图</div>
<div id="content">
<ul id="contentdp">本文来自 轻小说文库(http://www.wenku8.com)</ul>
&nbsp;&nbsp;&nbsp;&nbsp;第一段正文。<br />
<br />
&nbsp;&nbsp;&nbsp;&nbsp;第二段正文。<br />
<div class="divimage"><a href="https://pic.777743.xyz/3/3057/125425/165677.jpg"><img src="https://pic.777743.xyz/3/3057/125425/165677.jpg" class="imagecontent"></a></div>
&nbsp;&nbsp;&nbsp;&nbsp;图片后的正文。<br />
<ul id="contentdp">最新最全的日本动漫轻小说 轻小说文库</ul>
</div>
`;

const SHELF = `
<table class="grid">
<tr>
<td><input type="checkbox" value="11342085"></td>
<td class="even"><a href="https://www.wenku8.cc/modules/article/readbookcase.php?aid=2883&bid=11342085">义妹生活</a></td>
<td class="odd"><a href=authorarticle.php?author=三河ごーすと>三河ごーすと</a></td>
<td class="even"><a href="https://www.wenku8.cc/modules/article/readbookcase.php?aid=2883&bid=11342085&cid=176520">最新章节</a></td>
<td class="odd"><a href="#"></a></td>
<td class="odd" align="center">26-06-22</td>
</tr>
<tr>
<td><input type="checkbox" value="11357362"></td>
<td class="even"><a href="https://www.wenku8.cc/modules/article/readbookcase.php?aid=2580&bid=11357362">天使大人</a></td>
<td class="odd"><a href=authorarticle.php?author=佐伯さん>佐伯さん</a></td>
<td class="even"><a href="https://www.wenku8.cc/modules/article/readbookcase.php?aid=2580&bid=11357362&cid=174934">插图</a></td>
<td class="odd"><a href="#"></a></td>
<td class="odd" align="center">26-04-06</td>
</tr>
</table>
`;

const TAGS = `
<a href="tags.php?t=校园">校园</a>
<a href=tags.php?t=青春>青春</a>
<a href="tags.php?t=校园">校园</a>
`;

describe('文库8 HTML 解析', () => {
  it('解析列表书卡和分页', () => {
    const books = parseBookCards(CARD_LIST);
    expect(books).toHaveLength(2);
    expect(books[0]).toMatchObject({
      aid: 3110,
      title: '春夏秋冬代行者',
      author: '晓佳奈',
      category: '电击文库',
      status: '连载中',
      wordCount: '1221K',
      anime: true,
    });
    expect(books[0].tags).toEqual(['奇幻', '冒险', '战斗']);
    expect(books[1].status).toBe('已完结');
    expect(parsePagination(CARD_LIST)).toEqual({
      page: 1,
      totalPages: 224,
    });
  });

  it('解析书页详情', () => {
    const book = parseBookDetail(BOOK_DETAIL, 3057);
    expect(book).toMatchObject({
      aid: 3057,
      title: '败北女角太多了！(败犬女主太多了！)',
      author: '雨森焚火',
      category: '小学馆',
      status: '连载中',
      wordCount: '1284925字',
      latestChapterId: 184159,
      anime: true,
    });
    expect(book?.tags).toEqual(['校园', '欢乐向', '青春', '恋爱']);
    expect(book?.intro).toContain('温水和彦');
    expect(book?.cover).toContain('3057s.jpg');
    expect(book?.directoryUrl).toBe('/novel/3/3057/index.htm');
    expect(book?.downloads).toHaveLength(4);
    expect(book?.downloads[0]).toMatchObject({
      type: 'txt',
      label: 'TXT简繁分卷',
    });
    expect(book?.downloads[3].url).toContain('type=jar');
  });

  it('解析电子书下载页', () => {
    const txt = parseDownloadPage(DOWNLOAD_TXT, 'txt');
    expect(txt.title).toContain('TXT分卷下载');
    expect(txt.entries).toHaveLength(2);
    expect(txt.entries[0].label).toBe('第一卷');
    expect(txt.entries[0].links.map((item) => item.label)).toEqual([
      '简体(G)',
      '简体(U)',
      '繁体(U)',
    ]);
    expect(txt.entries[0].links[0].url).toContain('type=gbk');

    const full = parseDownloadPage(DOWNLOAD_FULL, 'txtfull');
    expect(full.entries).toHaveLength(1);
    expect(full.entries[0].links).toHaveLength(4);
    expect(full.entries[0].links[0]).toMatchObject({
      label: '简体(G) · 载点一',
    });
  });

  it('解析书评列表和帖子回复', () => {
    const threads = parseReviewThreads(REVIEW_LIST);
    expect(threads).toHaveLength(2);
    expect(threads[0]).toMatchObject({
      rid: 322730,
      title: '闷骚温水',
      replies: 0,
      views: 9,
      author: '殘枝枯木',
      updatedAt: '2026-11-30 13:31:26',
    });

    const thread = parseReviewThread(REVIEW_THREAD);
    expect(thread.title).toBe('2027的这本轻小说真厉害榜单已经出了？');
    expect(thread.posts).toHaveLength(2);
    expect(thread.posts[0]).toMatchObject({
      floor: 1,
      author: 'yuipeachpie',
      uid: '2025771',
      level: '普通会员',
      joinedAt: '2026-10-28',
      experience: '23',
      points: '23',
      avatar: '',
      postedAt: '2026-11-29 11:21:49',
    });
    expect(thread.posts[1].avatar).toContain('avatar.wenku8.com');
    expect(thread.posts[1].content).toBe('第一行\n第二行');
  });

  it('解析分卷目录', () => {
    const directory = parseDirectory(DIRECTORY);
    expect(directory.volumes).toHaveLength(2);
    expect(directory.volumes[0].title).toBe('第一卷');
    expect(directory.volumes[0].chapters.map((item) => item.id)).toEqual([
      125416, 125417,
    ]);
    expect(directory.chapters).toHaveLength(4);
    expect(directory.chapters[2]).toMatchObject({
      id: 129869,
      volume: '第二卷',
    });
  });

  it('解析正文和插图，并过滤广告行', () => {
    const chapter = parseChapter(CHAPTER);
    expect(chapter.title).toBe('第一卷 插图');
    expect(chapter.blocks).toEqual([
      { type: 'text', text: '第一段正文。' },
      { type: 'text', text: '第二段正文。' },
      {
        type: 'image',
        src: 'https://pic.777743.xyz/3/3057/125425/165677.jpg',
        alt: '插图',
      },
      { type: 'text', text: '图片后的正文。' },
    ]);
  });

  it('解析书架行，bid 和 aid 分开', () => {
    const items = parseShelf(SHELF);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      aid: 2883,
      bid: 11342085,
      title: '义妹生活',
      author: '三河ごーすと',
      cid: 176520,
      chapterTitle: '最新章节',
    });
    expect(items[1].cover).toContain('2580s.jpg');
  });

  it('解析标签链接并去重', () => {
    expect(parseTags(TAGS)).toEqual([
      { label: '校园', href: 'tags.php?t=校园' },
      { label: '青春', href: 'tags.php?t=青春' },
    ]);
  });

  it('解析登录/注册结果和用户信息', () => {
    expect(parseLoginResult('<title>登录成功</title>欢迎您到来！').ok).toBe(
      true,
    );
    expect(
      parseLoginResult('<title>出现错误</title>错误原因：验证码错误！').message,
    ).toContain('验证码');
    expect(
      parseRegisterResult(
        '<title>出现错误</title>错误原因：该用户名已注册！',
      ),
    ).toMatchObject({ ok: false, message: '该用户名已注册！' });
    expect(
      parseUserDetail(
        '<td>用户ID：</td><td>1000001</td><td>用户名：</td><td>demo_user</td>',
      ),
    ).toEqual({ uid: '1000001', username: 'demo_user' });
  });

  it('解析「这本轻小说真厉害」现代双部门榜单', () => {
    const awards = parseAwardPage(
      `
<table class="grid" width="100%" align="center">
<caption>这本轻小说真厉害！2026 文库部门 TOP10</caption>
<tr><th>
<div style="TEXT-ALIGN: center; WIDTH: 100%;FLOAT: left">
<div style="TEXT-ALIGN: center; WIDTH: 19%; FLOAT: left"> <a href="/book/3988.htm" target="_blank" title="玩乐关系"><img src="http://img.wenku8.com/image/3/3988/3988s.jpg" border="0" width="90" height="127"></a><br /><a href="/book/3988.htm" target="_blank">玩乐关系</a> </div>
<div style="TEXT-ALIGN: center; WIDTH: 19%; FLOAT: left"> <a href="#" target="_blank" title="区区转生岂能填补内心的空洞"><img src="http://img.wenku8.com/image///s.jpg" border="0" width="90" height="127"></a><br /><a href="#" target="_blank">区区转生岂能填补内心的空洞</a> </div>
</div>
</th></tr>
</table>
<table class="grid" width="100%" align="center">
<caption>这本轻小说真厉害！2026 单行本部门 TOP10</caption>
<tr><th>
<div style="TEXT-ALIGN: center; WIDTH: 19%; FLOAT: left"> <a href="/book/4200.htm" target="_blank" title="Silent Witch 沉默魔女的秘密"><img src="http://img.wenku8.com/image/4/4200/4200s.jpg" border="0"></a><br /><a href="/book/4200.htm" target="_blank">Silent Witch 沉默魔女的秘密</a> </div>
</th></tr>
</table>
`,
      2026,
    );
    expect(awards.divisions.map((item) => item.id)).toEqual([
      'bunko',
      'tankobon',
    ]);
    expect(awards.divisions[0].title).toContain('文库部门');
    expect(awards.divisions[0].entries).toEqual([
      {
        rank: 1,
        title: '玩乐关系',
        aid: 3988,
        cover: 'http://img.wenku8.com/image/3/3988/3988s.jpg',
      },
      {
        rank: 2,
        title: '区区转生岂能填补内心的空洞',
        aid: null,
        cover: '',
      },
    ]);
    expect(awards.divisions[1].entries[0]).toMatchObject({
      rank: 1,
      aid: 4200,
    });
  });

  it('解析「这本轻小说真厉害」早年 TOP20 榜单', () => {
    const awards = parseAwardPage(
      `
<table class="grid" width="100%" align="center">
<caption>这本轻小说真厉害！2015 TOP20</caption>
<tr><th>
<div style="TEXT-ALIGN: center; WIDTH: 19%; FLOAT: left"><a href="/book/1213.htm" title="果然我的青春恋爱喜剧搞错了"><img src="http://img.wenku8.com/image/1/1213/1213s.jpg"></a><br /><a href="/book/1213.htm">果然我的青春恋爱喜剧搞错了</a></div>
<div style="TEXT-ALIGN: center; WIDTH: 19%; FLOAT: left"><a href="#" title="某本未收录作品"><img src="#"></a><br /><a href="#">某本未收录作品</a></div>
</th></tr>
</table>
`,
      2015,
    );
    expect(awards.divisions).toHaveLength(1);
    expect(awards.divisions[0].id).toBe('overall');
    expect(awards.divisions[0].entries).toEqual([
      {
        rank: 1,
        title: '果然我的青春恋爱喜剧搞错了',
        aid: 1213,
        cover: 'http://img.wenku8.com/image/1/1213/1213s.jpg',
      },
      { rank: 2, title: '某本未收录作品', aid: null, cover: '' },
    ]);
  });

  it('实体解码', () => {
    expect(decodeEntities('&amp;&lt;&#65;&#x42;&nbsp;')).toBe('&<AB ');
  });
});
