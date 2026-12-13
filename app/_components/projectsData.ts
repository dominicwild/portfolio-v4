export type ProjectMedia =
    | {
          kind: "image";
          card1x: string;
          card2x: string;
          full: string;
      }
    | {
          kind: "animated-image";
          src: string;
          full: string;
      }
    | {
          kind: "video";
          src: string;
          poster: string;
      };

export type ProjectData = {
    image: string;
    media: ProjectMedia;
    descriptionFile: string;
    githubLink?: string;
    liveDeploymentLink?: string;
    dateDeveloped: Date;
};

const cdnRootUrl = "https://cdn.jsdelivr.net/gh/dominicwild/portfolio-v4@master/resources";
const optimizedRootUrl = `${cdnRootUrl}/optimized`;

function staticImage(filename: string): { image: string; media: ProjectMedia } {
    const stem = filename.replace(/\.[^.]+$/, "");
    const full = `${cdnRootUrl}/${filename}`;
    return {
        image: full,
        media: {
            kind: "image",
            card1x: `${optimizedRootUrl}/${stem}-1x.webp`,
            card2x: `${optimizedRootUrl}/${stem}-2x.webp`,
            full,
        },
    };
}

function videoAnimation(filename: string): { image: string; media: ProjectMedia } {
    const stem = filename.replace(/\.[^.]+$/, "");
    return {
        image: `${cdnRootUrl}/${filename}`,
        media: {
            kind: "video",
            src: `${optimizedRootUrl}/${stem}.mp4`,
            poster: `${optimizedRootUrl}/${stem}-poster.webp`,
        },
    };
}

function animatedWebp(filename: string): { image: string; media: ProjectMedia } {
    const stem = filename.replace(/\.[^.]+$/, "");
    const webpUrl = `${optimizedRootUrl}/${stem}.webp`;
    return {
        image: `${cdnRootUrl}/${filename}`,
        media: {
            kind: "animated-image",
            src: webpUrl,
            full: webpUrl,
        },
    };
}

export const projectsData: ProjectData[] = [
    {
        ...staticImage("friend-cards-coop.png"),
        descriptionFile: "markdown/projects/friend-cards-coop.md",
        dateDeveloped: new Date(Date.parse("1 Nov 2026")),
        liveDeploymentLink: "https://co-op.friend-cards.com",
    },
    {
        ...staticImage("friend-cards-quiz.png"),
        descriptionFile: "markdown/projects/friend-cards-quiz.md",
        dateDeveloped: new Date(Date.parse("13 Sep 2026")),
        liveDeploymentLink: "https://quiz.friend-cards.com",
    },
    {
        ...staticImage("sky-site.png"),
        descriptionFile: "markdown/projects/sky-site.md",
        dateDeveloped: new Date(Date.parse("3 Apr 2025")),
        githubLink: "https://github.com/dominicwild/sky-tools",
        liveDeploymentLink: "https://sky.dominicwild.com",
    },
    {
        ...staticImage("blog.png"),
        descriptionFile: "markdown/projects/blog.md",
        dateDeveloped: new Date(Date.parse("2 Apr 2025")),
        githubLink: "https://github.com/dominicwild/dom-blog",
        liveDeploymentLink: "https://blog.dominicwild.com",
    },
    {
        ...staticImage("portfolio-v4.png"),
        descriptionFile: "markdown/projects/portfolio-v4.md",
        dateDeveloped: new Date(Date.parse("1 Apr 2025")),
        githubLink: "https://github.com/dominicwild/portfolio-v4",
    },
    {
        ...staticImage("portfolio-site.png"),
        descriptionFile: "markdown/projects/portfolio-v1.md",
        dateDeveloped: new Date(Date.parse("1 Jul 2019")),
        githubLink: "https://github.com/dominicwild/Portfolio-Site",
    },
    {
        ...videoAnimation("snooker3.gif"),
        descriptionFile: "markdown/projects/pool.md",
        dateDeveloped: new Date(Date.parse("1 Apr 2016")),
        githubLink: "https://github.com/dominicwild/Java-Pool-Game",
    },
    {
        ...videoAnimation("krooza-small.gif"),
        descriptionFile: "markdown/projects/krooza.md",
        dateDeveloped: new Date(Date.parse("1 Oct 2016")),
        githubLink: "https://github.com/dominicwild/Krooza",
    },
    {
        ...videoAnimation("heart.gif"),
        descriptionFile: "markdown/projects/ar-mobile-app.md",
        dateDeveloped: new Date(Date.parse("1 Oct 2018")),
        githubLink: "https://github.com/dominicwild/HEART",
    },
    {
        ...staticImage("microbit.jpg"),
        descriptionFile: "markdown/projects/microbit-mesh.md",
        dateDeveloped: new Date(Date.parse("1 Oct 2017")),
        githubLink: "https://github.com/dominicwild/MicroBitMesh",
    },
    {
        ...staticImage("nlp.png"),
        descriptionFile: "markdown/projects/nlp-language-classifier.md",
        dateDeveloped: new Date(Date.parse("1 Oct 2018")),
        githubLink: "https://github.com/dominicwild/Java-Corpus-Language-Classifier",
    },
    {
        ...videoAnimation("social2.gif"),
        descriptionFile: "markdown/projects/enterprise-social-network.md",
        dateDeveloped: new Date(Date.parse("1 Jan 2019")),
        githubLink: "https://github.com/dominicwild/SocialNetwork",
    },
    {
        ...animatedWebp("auction_system.gif"),
        descriptionFile: "markdown/projects/distributed-auction-system.md",
        dateDeveloped: new Date(Date.parse("1 Nov 2017")),
        githubLink: "https://github.com/dominicwild/Auction-System",
    },
    {
        ...staticImage("dht.png"),
        descriptionFile: "markdown/projects/distributed-storage-worker.md",
        dateDeveloped: new Date(Date.parse("1 Nov 2018")),
        githubLink: "https://github.com/dominicwild/Distributed-Storage-Worker-System",
    },
].sort(
    (project, otherProject) => otherProject.dateDeveloped.getTime() - project.dateDeveloped.getTime()
);
