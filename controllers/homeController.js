export const homePage = (req, res) => {
  // Always render the home/landing page regardless of session state.
  // Users who are logged in and want to go to their dashboard can use
  // the navbar or sidebar — opening the app fresh always shows the home page.
  res.render("home", { title: "Home" });
};
